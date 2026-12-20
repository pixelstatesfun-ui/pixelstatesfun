-- Checking requirements for placing pixels, calculating cooldown
-- of user and incrementing pixel counts within redis itself.
-- Does not set pixels directly. Pixels are set in batches
-- in RedisCanvas.js
-- Keys:
--   ipCD: 'cd:canvasId:ip:ip'
--   uCD: 'cd:canvasId:id:userId'
--     'nope' if not logged in
--   chunk: 'ch:canvasId:i:j'
--   rankset: 'rank' sorted set of pixelcount
--   dailyset: 'rankd' sorted set of daily pixelcount
--     'nope' if not increasing ranks <- important
--   factionRankSet: 'frank' sorted set of faction pixelcount
--   factionDailySet: 'frankd' sorted set of daily faction pixelcount
--   countryset: sorted set for country stats
--   prevTop: sorted set of yesterdays top 10
-- Args:
--   clrIgnore: integer number of what colors are considered unset
--   blankColorIndex: additional palette index that counts as blank
--   canSkipBlankCooldown: whether this user may have zero blank cooldown
--   canSkipPixelCooldown: whether this user may have zero occupied cooldown
--   bcd: number blankPixelCooldown (fixed to cdFactor and 0 if admin)
--   pcd: number occupiedPixelCooldown (fixed to cdFactor and 0 if admin)
--   cds: maximum cooldown stack
--   cdIfNull: initial cooldown to use when no cooldown is stored
--   userId: '0' if not logged in
--   factionId: '0' if no faction
--   cc country code
--   req: requirements of canvas ('nope', unsigned integer or 'top')
--   dontIncreaseCounters: name says it all
--   off1, chunk offset of first pixel
--   off2, chunk offset of second pixel
--   ..., infinite pixels possible
-- Returns:
--   {
--     1: pixel return status code (check ui/placePixel.js)
--     2: amount of successfully set pixels
--     3: total cooldown of user
--     4: added cooldown of last pixel
--   }
local ret = {0, 0, 0, 0}
-- check if requirements for canvas met
if ARGV[10] ~= "nope" then
  if ARGV[7] == "0" then
    -- not logged in
    ret[1] = 6
    return ret;
  end
  if ARGV[10] == "top" then
    local pr = redis.call('zrank', KEYS[9], ARGV[7])
    if not pr or pr > 9 then
      -- not in yesterdays top 10
      ret[1] = 12;
      return ret;
    end
  else
    local req = tonumber(ARGV[10])
    if req > 0 then
      local sc = tonumber(redis.call('zscore', KEYS[4], ARGV[7]))
      if not sc or sc < req then
        -- not enough pxls placed
        ret[1] = 7;
        return ret
      end
    end
  end
end
-- get cooldown of user
local cd = redis.call('pttl', KEYS[1])
local existingCd = 0
if cd > 0 then
  existingCd = cd
end
if cd < 0 then
  cd = tonumber(ARGV[13])
end
if KEYS[2] ~= "nope" then
  local icd = redis.call('pttl', KEYS[2])
  if icd > existingCd then
    existingCd = icd
  end
  if icd > cd then
    cd = icd
  end
end
-- set pixels
local pxlcd = 0
local pxlcnt = 0
local cli = tonumber(ARGV[1])
local blankColorIndex = tonumber(ARGV[2])
local canSkipBlankCooldown = ARGV[3] == "1"
local canSkipPixelCooldown = ARGV[4] == "1"
local bcd = tonumber(ARGV[5])
local pcd = tonumber(ARGV[6])
local cds = tonumber(ARGV[12])
local initialCooldown = existingCd
local limitHit = false
local remainingCd = 0
for c = 14,#ARGV do
  local off = tonumber(ARGV[c]) * 8
  -- get color of pixel on canvas
  local sclr = redis.call('bitfield', KEYS[3], 'get', 'u8', off)
  sclr = sclr[1]
  -- check if protected (protected is last bit in u8)
  if sclr >= 128 then
    -- pixel protected
    ret[1] = 8
    break
  end
  -- calculate cooldown of pixel
  pxlcd = bcd
  local canSkipCooldown = canSkipBlankCooldown
  if sclr >= cli and sclr ~= blankColorIndex then
    pxlcd = pcd
    canSkipCooldown = canSkipPixelCooldown
  end
  if pxlcd == 0 and not canSkipCooldown then
    ret[1] = 5
    ret[3] = initialCooldown
    ret[4] = 0
    return ret
  end
  if cd + pxlcd > cds then
    -- The pixel stack is full; keep the remaining stack cooldown.
    ret[1] = 9
    limitHit = true
    remainingCd = math.max(0, cds - cd)
    break
  end
  cd = cd + pxlcd
  pxlcnt = pxlcnt + 1
end
-- increase counter if dontIncreaseCounters isn't set
if ARGV[11] == "0" and pxlcnt > 0 then
  -- set cooldown
  if cd > 0 then
    redis.call('set', KEYS[1], '', 'px', cd)
    if KEYS[2] ~= "nope" then
      redis.call('set', KEYS[2], '', 'px', cd)
    end
  end
  -- increment pixelcount
  if KEYS[5] ~= "nope" then
    -- daily and total rank
    if ARGV[7] ~= "0" then
      redis.call('zincrby', KEYS[4], pxlcnt, ARGV[7])
      redis.call('zincrby', KEYS[5], pxlcnt, ARGV[7])
      if ARGV[8] ~= "0" then
        redis.call('zincrby', KEYS[6], pxlcnt, ARGV[8])
        redis.call('zincrby', KEYS[7], pxlcnt, ARGV[8])
      end
    end
    -- country stats
    if ARGV[9] ~= "xx" then
      redis.call('zincrby', KEYS[8], pxlcnt, ARGV[9])
    end
  end
end

ret[2] = pxlcnt
if ARGV[11] ~= "0" then
  -- Dry-run check (e.g. captcha or verification required): never report
  -- simulated pixel cooldown or cdIfNull as consumed stack time.
  ret[3] = existingCd
  ret[4] = 0
elseif pxlcnt > 0 then
  ret[3] = cd
  if limitHit then
    ret[4] = remainingCd
  else
    ret[4] = pxlcd
  end
elseif limitHit then
  ret[3] = existingCd
  ret[4] = remainingCd
else
  ret[3] = existingCd
  ret[4] = 0
end
return ret
