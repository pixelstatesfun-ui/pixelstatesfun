/*
 * Form to log in or reset a password
 */
import { useState, useCallback } from 'preact/hooks';
import { Fragment } from 'preact';
import { memo } from 'preact/compat';
import { useDispatch } from '../store/react-redux/index.js';
import { t } from 'ttag';

import { u, cdn } from '../utils/utag.js';
import {
  validateEMail, validateName, validatePassword,
} from '../utils/validation.js';
import {
  requestLogin, requestNewPassword,
} from '../store/actions/fetch.js';
import { loginUser } from '../store/actions/index.js';
import { THREEPID_ABBR } from '../core/constants.js';
import { normalizeLoginIdentifier } from '../utils/browserCompat.js';

/* eslint-disable max-len */

function validateLogin(nameoremail, password) {
  const errors = [];
  const mailerror = (nameoremail.indexOf('@') !== -1)
    ? validateEMail(nameoremail)
    : validateName(nameoremail);
  if (mailerror) errors.push(mailerror);
  const passworderror = validatePassword(password);
  if (passworderror) errors.push(passworderror);
  return errors;
}

function validateEmail(email) {
  const errors = [];
  const mailerror = validateEMail(email);
  if (mailerror) errors.push(mailerror);
  return errors;
}

const inputStyles = {
  display: 'inline-block',
  width: '75%',
  maxWidth: '35em',
};

const logoStyle = {
  marginRight: 5,
};

const LogInForm = ({
  /*
   * on reauthenticate, we do not set cookies and get the token directly, which
   * is used for forced OpenID login window
   */
  title, onLoginSuccess, reauthenticate,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState([]);
  const [success, setSuccess] = useState(false);
  const [page, setPage] = useState('login');

  const dispatch = useDispatch();

  const changePage = useCallback((newPage) => () => {
    setSuccess(false);
    setErrors([]);
    setPage(newPage);
  }, []);

  const submitLogin = useCallback(async (evt) => {
    evt.preventDefault();
    if (submitting) {
      return;
    }
    const nameoremail = normalizeLoginIdentifier(evt.target.nameoremail?.value);
    const password = evt.target.password?.value || '';
    /* durationsel is ignored server-side if we reauthenticate */
    const durationsel = evt.target.durationsel
      ? evt.target.durationsel.value
      : 24 * 31;

    const valErrors = validateLogin(nameoremail, password);
    if (valErrors.length > 0) {
      setErrors(valErrors);
      return;
    }

    setSubmitting(true);
    const resp = await requestLogin(
      nameoremail, password, durationsel, reauthenticate,
    );
    const { errors: respErrors, me, token } = resp || {};
    setSubmitting(false);
    if (respErrors) {
      setErrors(respErrors);
      return;
    }
    if (onLoginSuccess) {
      onLoginSuccess({ me, token });
    }
    dispatch(loginUser(me));
  }, [submitting, onLoginSuccess, reauthenticate, dispatch]);

  const submitRestore = useCallback(async (evt) => {
    evt.preventDefault();
    if (submitting) {
      return;
    }
    const email = normalizeLoginIdentifier(evt.target.email?.value);
    const valErrors = validateEmail(email);
    if (valErrors.length > 0) {
      setErrors(valErrors);
      return;
    }

    setSubmitting(true);
    const resp = await requestNewPassword(email);
    const { errors: respErrors } = resp || {};
    setSubmitting(false);
    if (respErrors) {
      setErrors(respErrors);
      return;
    }
    setSuccess(true);
  }, [submitting]);


  const path = encodeURIComponent(window.location.pathname + window.location.search + window.location.hash);

  return (
    <div className="content">
      {(title) && <p>{title}</p>}
      {(() => {
        switch (page) {
          case 'login':
            return (
              <Fragment key="log">
                <h2>{t`Login with Name or Mail:`}</h2>
                <form onSubmit={submitLogin}>
                  {errors.map((error) => (
                    <p key={error} className="errormessage">
                      <span>{t`Error`}</span>:&nbsp;{error}
                    </p>
                  ))}
                  <input
                    style={inputStyles}
                    name="nameoremail"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    type="text"
                    placeholder={t`Name or Email`}
                  /><br />
                  <input
                    style={inputStyles}
                    name="password"
                    autoComplete="current-password"
                    type="password"
                    placeholder={t`Password`}
                  />
                  <p>
                    {t`Stay logged in: `}
                    <select defaultValue={24 * 31} name="durationsel">
                      <option value={0}>{t`Until the browser closes`}</option>
                      <option value={24 * 7}>{t`For one week`}</option>
                      <option value={24 * 31}>{t`For one month`}</option>
                      <option value={24 * 265}>{t`For one year`}</option>
                      <option value="forever">{t`Forever`}</option>
                    </select>
                  </p>
                  <p>
                    <button type="submit" disabled={submitting}>
                      {(submitting) ? '...' : t`LogIn`}
                    </button>
                  </p>
                </form>

                <p>
                  <span
                    className="modallink"
                    onClick={changePage('restore')}
                    role="presentation"
                  >
                    {t`I forgot my Password.`}
                  </span>
                </p>
                {(!reauthenticate && window.ssv?.availableTp?.length > 0) && (
                  <Fragment key="tp">
                    <h2>{t`or login with:`}</h2>
                    {window.ssv.availableTp.map((abbr) => {
                      const providerName = THREEPID_ABBR[abbr];
                      return (
                        <a href={u`/tp/${abbr}?o=${path}`} key={abbr}>
                          <img
                            style={logoStyle}
                            width={32}
                            src={cdn`/${providerName.toLowerCase()}logo.svg`}
                            title={providerName}
                            alt={providerName}
                          />
                        </a>
                      );
                    })}
                  </Fragment>
                )}
              </Fragment>
            );
          case 'restore':
            return (
              <Fragment key="rest">
                <h2>{t`Reset your password`}</h2>
                {(success) ? (
                  <Fragment key="succ">
                    <p className="modalmessage">
                      {t`Sent you a mail with instructions to reset your password.`}
                    </p>
                    <button type="button" onClick={changePage('login')}>
                      {t`Back`}
                    </button>
                  </Fragment>
                ) : (
                  <Fragment key="do">
                    <p>
                      {t`Enter your mail address and we will send you a new password:`}
                    </p><br />
                    <form onSubmit={submitRestore}>
                      {errors.map((error) => (
                        <p key={error} className="errormessage"><span>{t`Error`}</span>
                          :&nbsp;{error}</p>
                      ))}
                      <input
                        style={inputStyles}
                        name="email"
                        autoComplete="email"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        type="email"
                        placeholder={t`Email`}
                      />
                      <br />
                      <button type="submit" disabled={submitting}>
                        {(submitting) ? '...' : t`Submit`}
                      </button>
                      <button type="button" onClick={changePage('login')}>
                        {t`Cancel`}
                      </button>
                    </form>
                  </Fragment>
                )}
              </Fragment>
            );
          default:
            return null;
        }
      })()}
    </div>
  );
};

export default memo(LogInForm);
