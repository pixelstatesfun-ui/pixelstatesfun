/*
 * express middlewares for handling ip information
 */
import { createHash } from 'node:crypto';
import {
  PROXYCHECK_LOG_ONLY, USE_XREALIP, TIMEBLOCK_IPS,
} from '../core/config.js';
import {
  sanitizeIPString, ipToHex, getHostFromRequest,
} from '../utils/intel/ip.js';
import { getIPIntelOverShards } from '../utils/intel/index.js';
import { queue } from '../utils/queue.js';
import { getIPAllowance, touchIP } from '../data/sql/IP.js';
import { getIPVerification } from '../data/sql/Captcha.js';
import { parseListOfBans } from '../data/sql/Ban.js';
import {
  getVisitorIPFromRequest, isCloudflareIP,
} from '../utils/intel/cloudflare.js';
import { isConfirmedProxy } from '../utils/intel/risk.js';
import { observeVisit } from '../utils/intel/PuChecker.js';
import {
  DEFAULT_IP_ALLOWANCE_POLICY,
  planIPIntelExecution,
  raceWithInlineBudget,
} from '../utils/ipAllowancePolicy.js';

const getIPAllowanceQueued = queue(getIPAllowance);

function applyIntelData(allowance, whoisData, proxyCheckData) {
  if (whoisData) {
    allowance.whoisExpiresTs = whoisData.expiresTs;
    allowance.country = whoisData.country || 'xx';
  }
  if (proxyCheckData) {
    allowance.proxyCheckExpiresTs = proxyCheckData.expiresTs;
    allowance.isProxy = isConfirmedProxy(proxyCheckData);
    allowance.proxyRisk = proxyCheckData.risk;
    allowance.proxyConfidence = proxyCheckData.confidence;
    allowance.proxyRepetition = proxyCheckData.repetition;
    allowance.proxyType = proxyCheckData.type;
    allowance.providerVotes = proxyCheckData.providerVotes;
  }
}

export class IP {
  /* expressjs request object */
  #req;
  /*
   * {
   *   lastSeen,
   *   isWhitelisted,
   *   isBanned,
   *   isProxy,
   *   country: two letter country code,
   *   whoisExpires: Date object for when whois expires,
   *   proxyCheckExpires: Date object for when proxycheck expires,
   * }
   */
  #allowance;
  #allowancePromise = null;
  #backgroundIntelPromise = null;
  /* null | boolean */
  isProxy = null;
  /* null | boolean */
  isBanned = null;
  /* null | boolean */
  isMuted = null;
  /* null | boolean */
  isWhitelisted = null;
  /*
   * timestamp when ban should be rechecked,
   * null means to never recheck (so if not banned or perma banned)
   */
  banRecheckTs = null;
  /*
   * if we need a captcha or challenge
   */
  captchaNeeded = true;
  challengeNeeded = true;
  /*
   * when to recheck for needed captcha or challenge
   */
  verificationRecheckTs = 0;

  constructor(req) {
    this.#req = req;
  }

  /**
   * @return ip as string, IPv6 cut to 64bit block
   */
  get ipString() {
    const req = this.#req;
    let ipString;
    if (USE_XREALIP) {
      ipString = getVisitorIPFromRequest(req);
    }
    if (!ipString) {
      const remoteAddress = req.socket?.remoteAddress
        || req.connection.remoteAddress;
      if (!isCloudflareIP(remoteAddress)) {
        ipString = remoteAddress;
      }
    }
    if (!ipString || isCloudflareIP(ipString)) {
      return null;
    }
    ipString = sanitizeIPString(ipString);
    Object.defineProperty(this, 'ipString', { value: ipString });
    return ipString;
  }

  /**
   * @return null | string blockedInterval, blocked users can not see the
   * canvas during defined daytime, but see a message instead and can interact
   * with chat
   */
  get blockedInterval() {
    let blockedInterval;
    if (TIMEBLOCK_IPS) {
      const timeBlockProps = TIMEBLOCK_IPS.get(this.ipString);
      if (timeBlockProps) {
        [blockedInterval] = timeBlockProps;
      }
    } else {
      blockedInterval = null;
    }
    Object.defineProperty(this, 'blockedInterval', { value: blockedInterval });
    return blockedInterval;
  }

  /**
   * @return ip as hex string, IPv6 cut to 64bit block
   */
  get ipHex() {
    return ipToHex(this.ipString);
  }

  /**
   * @return ip as Number (IPv4) or BigInt (IPv6)
   */
  get ipNum() {
    const ipHex = `0x${this.ipHex}`;
    return (ipHex.lengh > 10) ? BigInt(ipHex) : Number(ipHex);
  }

  /**
   * @return lower case two letter country code of ip if given by header
   */
  get country() {
    const cc = this.#req.headers['cf-ipcountry'];
    if (typeof cc === 'string' && /^[a-z]{2}$/i.test(cc)) {
      return cc.toLowerCase();
    }
    /*
     * in case ttag middleware is loaded, get country of language
     */
    return this.#req.langCountry || 'xx';
  }

  toString() {
    return this.ipString;
  }

  toHex() {
    return this.ipHex;
  }

  toNum() {
    return this.ipNum;
  }

  /**
   * get host
   * @param includeProto include the http:// part (default true)
   * @param stripSub strip subdomains and heep the dot (default: false)
   * @return host from request
   */
  getHost(includeProto, stripSub) {
    return getHostFromRequest(this.#req, includeProto, stripSub);
  }

  /**
   * update lastSeen timestamps of IP
   * @return Promise<boolean>
   */
  touch() {
    if (!this.#allowance
      || this.#allowance.lastSeen.getTime() > Date.now() - 10 * 60 * 1000
    ) {
      return false;
    }
    return touchIP(this.ipString);
  }

  refresh() {
    this.verificationRecheckTs = 0;
    return this.getAllowance(true);
  }

  /**
   * fetch verification status (captcha, js challenge) of ip
   * @return { captchaNeeded, challengeNeeded }
   */
  async getVerification() {
    const currentTs = Date.now();
    if (this.verificationRecheckTs !== null
      && this.verificationRecheckTs < currentTs
    ) {
      const { ipString } = this;
      const {
        captchaExpiresTs, challengeExpiresTs,
      } = await getIPVerification(ipString);

      this.verificationRecheckTs = captchaExpiresTs;
      if (challengeExpiresTs !== null
        && challengeExpiresTs < this.verificationRecheckTs
      ) {
        this.verificationRecheckTs = challengeExpiresTs;
      }

      this.challengeNeeded = (
        challengeExpiresTs !== null && challengeExpiresTs < currentTs
      );
      this.captchaNeeded = (
        captchaExpiresTs !== null && captchaExpiresTs < currentTs
      );

      if (this.verificationRecheckTs !== null
        && this.verificationRecheckTs < currentTs
      ) {
        /* limit recheck time */
        this.verificationRecheckTs = currentTs + 3000;
      }
    }
    return {
      captchaNeeded: this.captchaNeeded,
      challengeNeeded: this.challengeNeeded,
    };
  }

  /* first-party telemetry for PuChecker, identifiers are hashed */
  #observe() {
    const headers = this.#req.headers || {};
    const hash = (str) => createHash('sha256').update(str).digest('hex')
      .slice(0, 24);
    const token = /(?:^|;\s*)ppfun\.session=([^;]+)/.exec(headers.cookie || '');
    observeVisit(
      this.ipString,
      token ? hash(token[1]) : '',
      hash(`${headers['user-agent']}|${headers['accept-language']}`),
    );
  }

  #commitAllowanceState(allowance) {
    /*
     * Prefer Cloudflare country for flag display; use IPQS/WHOIS only as
     * fallback when Cloudflare has no valid country code.
     */
    const cfCountry = this.#req.headers['cf-ipcountry'];
    const hasCfCountry = typeof cfCountry === 'string'
      && /^[a-z]{2}$/i.test(cfCountry);
    const hasIntelCountry = /^[a-z]{2}$/i.test(allowance.country || '');
    if (hasIntelCountry && !hasCfCountry) {
      Object.defineProperty(this, 'country', {
        value: allowance.country,
        configurable: true,
      });
    }

    const [isBanned, isMuted, banRecheckTs] = parseListOfBans(allowance.bans);
    this.isBanned = isBanned;
    this.isMuted = isMuted;
    this.isWhitelisted = allowance.isWhitelisted;
    this.banRecheckTs = banRecheckTs;
    const wouldBlock = !allowance.isWhitelisted && allowance.isProxy;
    const hasProxyObservation = allowance.providerVotes
      && allowance.providerVotes.verdict !== 'clean'
      && allowance.providerVotes.verdict !== 'unknown';
    if (hasProxyObservation && PROXYCHECK_LOG_ONLY) {
      const sourceSummary = (allowance.providerVotes.sources || [])
        .map(({ name, status }) => `${name}:${status}`)
        .join(',');
      console.info(
        'Proxy check dry-run observation:',
        `verdict=${allowance.providerVotes.verdict}`,
        `votes=${allowance.providerVotes.summary || 'unavailable'}`,
        `sources=${sourceSummary || 'none'}`,
        `country=${allowance.country || 'xx'}`,
        `type=${allowance.proxyType || 'unknown'}`,
        `risk=${allowance.proxyRisk ?? 'unknown'}`,
        `confidence=${allowance.proxyConfidence ?? 'unknown'}`,
      );
    }
    this.isProxy = wouldBlock && !PROXYCHECK_LOG_ONLY;
    this.#allowance = allowance;
  }

  #scheduleBackgroundIntel(ipString, needWhois, needProxyCheck, allowance) {
    if ((!needWhois && !needProxyCheck) || this.#backgroundIntelPromise) {
      return;
    }
    const deferUntil = Date.now()
      + DEFAULT_IP_ALLOWANCE_POLICY.backgroundRefreshCooldownMs;
    if (needWhois && allowance.whoisExpiresTs < deferUntil) {
      allowance.whoisExpiresTs = deferUntil;
    }
    if (needProxyCheck && allowance.proxyCheckExpiresTs < deferUntil) {
      allowance.proxyCheckExpiresTs = deferUntil;
    }
    this.#backgroundIntelPromise = Promise.resolve()
      .then(() => getIPIntelOverShards(ipString, needWhois, needProxyCheck))
      .then(([whoisData, proxyCheckData]) => {
        applyIntelData(allowance, whoisData, proxyCheckData);
        this.#commitAllowanceState(allowance);
      })
      .catch((error) => {
        console.error(`IP background intel error: ${error.message}`);
      })
      .finally(() => {
        this.#backgroundIntelPromise = null;
      });
  }

  /**
   * fetch allowance data of ip
   * @param refresh whether we should refetch it, even if we have it already
   * @return { isBanned, isProxy, isMuted, isWhitelisted }
   */
  async getAllowance(refresh = false) {
    const currentTs = Date.now();
    this.#observe();

    const needsLoad = !this.#allowance || refresh
      || this.#allowance.whoisExpiresTs < currentTs
      || this.#allowance.proxyCheckExpiresTs < currentTs
      || (this.banRecheckTs !== null && this.banRecheckTs < currentTs);

    if (needsLoad) {
      if (!this.#allowancePromise) {
        this.#allowancePromise = (async () => {
          const { ipString } = this;
          const allowance = await getIPAllowanceQueued(ipString);

          /* fetch whois and proxycheck without stalling pixel placement */
          const needWhois = allowance.whoisExpiresTs < currentTs;
          const needProxyCheck = allowance.proxyCheckExpiresTs < currentTs;
          const plan = planIPIntelExecution({
            needWhois,
            needProxyCheck,
            isWhitelisted: allowance.isWhitelisted,
            proxyCheckLogOnly: PROXYCHECK_LOG_ONLY,
          });

          if (plan.shouldWaitProxyInline) {
            const proxyPromise = getIPIntelOverShards(ipString, false, true);
            try {
              const { timedOut, value } = await raceWithInlineBudget(
                proxyPromise,
                DEFAULT_IP_ALLOWANCE_POLICY.inlineProxyCheckTimeoutMs,
              );
              if (!timedOut && Array.isArray(value)) {
                applyIntelData(allowance, value[0], value[1]);
              } else if (timedOut) {
                allowance.proxyCheckExpiresTs = currentTs
                  + DEFAULT_IP_ALLOWANCE_POLICY.failedProxyRetryDelayMs;
                proxyPromise
                  .then(([whoisData, proxyCheckData]) => {
                    applyIntelData(allowance, whoisData, proxyCheckData);
                    this.#commitAllowanceState(allowance);
                  })
                  .catch((error) => {
                    console.error(`IP delayed proxy intel error: ${error.message}`);
                  });
              }
            } catch (error) {
              console.error(`IP Error on getIPAllowance: ${error.message}`);
              allowance.isProxy = false;
              allowance.proxyCheckExpiresTs = currentTs
                + DEFAULT_IP_ALLOWANCE_POLICY.failedProxyRetryDelayMs;
            }
          }

          if (plan.shouldRefreshInBackground) {
            this.#scheduleBackgroundIntel(
              ipString,
              plan.backgroundWhois,
              plan.backgroundProxyCheck,
              allowance,
            );
          }

          this.#commitAllowanceState(allowance);
        })().finally(() => {
          this.#allowancePromise = null;
        });
      }
      await this.#allowancePromise;
    }
    return {
      isBanned: this.isBanned,
      isProxy: this.isProxy,
      isMuted: this.isMuted,
      isWhitelisted: this.isWhitelisted,
    };
  }
}

/*
 * express middleware to add IP object to request
 */
export function parseIP(req, res, next) {
  const ip = new IP(req);
  if (!ip.ipString) {
    next(new Error(
      'Could not determine visitor IP; refusing to process a proxy IP.',
    ));
    return;
  }
  Object.defineProperty(req, 'ip', { value: ip });
  next();
}

/*
 * express middleware to resolve IP allowance in a promise under req.promise,
 * must be called after parseIP.
 * Promise can be resolved by './promises.js' middleware.
 * This has the purpose to allow other actions to happen while we wait.
 */
export async function ipAllowancePromisified(req, res, next) {
  if (!req.promise) {
    req.promise = [];
  }
  req.promise.push(req.ip.getAllowance());
  next();
}
