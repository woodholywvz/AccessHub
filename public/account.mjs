import { needs } from './routing.mjs';
import { tx, esc, lx, icon, checked, errorSlot, selected } from './ui.mjs';
import { edgeName } from './place.mjs';

export function checks(lang, values, keys, prefix = '') {
  return '<div class="feature-checks">' + keys.map(key => '<label class="feature-check"><input type="checkbox" name="' + prefix + key +
    '"' + checked(Array.isArray(values) ? values.includes(key) : values?.[key]) + '><span>' + tx(lang, key) + '</span></label>').join('') + '</div>';
}

export function rampLimitField(lang, profile, id) {
  return '<fieldset class="ramp-limit"><legend>' + tx(lang, 'maxRampSlope') + '</legend><div class="ramp-limit-controls">' +
    '<input name="maxRampSlope" type="number" min="0" max="100" step="any" inputmode="decimal" value="' + esc(profile.maxRampSlope ?? '') +
    '" aria-label="' + tx(lang, 'maxRampSlope') + '" aria-describedby="' + id + '">' +
    '<button class="chip" type="button" data-action="ramp-preset" data-value="5">' + tx(lang, 'gentleRampPreset') + '</button>' +
    '<button class="chip" type="button" data-action="ramp-preset" data-value="10">' + tx(lang, 'steeperRampPreset') + '</button></div>' +
    '<small id="' + id + '">' + tx(lang, 'maxRampSlopeHint') + '</small></fieldset>';
}

const chatGPTSignIn = '/signin-with-chatgpt?return_to=%2F%23%2Fprofile';

function chatGPTOption(lang, identity, role = '') {
  return identity
    ? '<button type="button" class="button secondary" data-action="chatgpt-register" data-value="' + esc(role) + '">' + tx(lang, 'continueChatGPT') + '</button>'
    : '<a class="button secondary" href="' + chatGPTSignIn + '" target="_top"' +
      (role ? ' data-onboarding-role="' + esc(role) + '"' : '') + '>' + tx(lang, 'chatgptSignIn') + '</a>';
}

function accountMethods({ lang, hosted, methods, identity, user }) {
  if (!hosted || !methods || methods.chatgpt && methods.password) return '';
  const sameEmail = identity?.email.toLowerCase() === user.email.toLowerCase();
  const control = !methods.password
    ? '<button class="button secondary" data-action="account-password">' + tx(lang, 'addPassword') + '</button>'
    : sameEmail ? '<button class="button secondary" data-action="link-chatgpt">' + tx(lang, 'linkChatGPT') + '</button>'
      : '<a class="button secondary" href="' + chatGPTSignIn + '" target="_top">' + tx(lang, 'linkChatGPT') + '</a>';
  return '<section class="surface profile-org"><h2>' + tx(lang, 'signInMethods') + '</h2><p>' +
    tx(lang, methods.password ? 'linkChatGPTHint' : 'addPasswordHint') + '</p>' + control + '</section>';
}

function adminPanel(lang, organizationCodes, demoMode) {
  return (demoMode ? '' : '<form class="surface profile-form profile-admin" data-form="grant-admin"><h2>' + tx(lang, 'adminAccess') + '</h2><p>' +
    tx(lang, 'adminGrantHint') + '</p><label><span>' + tx(lang, 'adminRecipient') + '</span><input name="email" type="email" required ' +
    'maxlength="250" autocomplete="off" autocapitalize="none" spellcheck="false"></label>' + errorSlot() +
    '<button class="button primary">' + tx(lang, 'adminGrant') + '</button><p class="admin-result" role="status" hidden></p></form>') +
    (organizationCodes ? '<section class="surface profile-org"><h2>' + tx(lang, 'claimCodes') + '</h2><p>' +
      tx(lang, 'claimCodesHelp') + '</p><a class="button secondary" href="#/">' + tx(lang, 'chooseClaimPlace') + '</a></section>' : '');
}

function demoViewPanel(lang, current) {
  return '<label class="demo-view-control"><span>' + tx(lang, 'demoView') + '</span><select id="demo-view" aria-label="' + tx(lang, 'demoView') + '">' +
    ['admin', 'organization', 'visitor'].map(role => '<option value="' + role + '"' + selected(role === current) + '>' + tx(lang, role) + '</option>').join('') +
    '</select><small>' + tx(lang, 'demoViewHint') + '</small></label>';
}

export function profilePage(state) {
  const { lang, user, hosted, identity } = state;
  if (!user) return '<div class="surface auth-intro"><span class="place-icon mint">' + icon('user', 27) + '</span><h1>' +
    tx(lang, 'accountTitle') + '</h1><p>' + tx(lang, 'signInIntro') + '</p><div class="inline-actions">' +
    '<button class="button primary" data-action="login">' + tx(lang, hosted ? 'emailSignIn' : 'signIn') +
    '</button><button class="button secondary" data-action="register">' + tx(lang, 'register') + '</button></div>' +
    (hosted ? '<div class="auth-other">' + chatGPTOption(lang, identity) + '</div>' : '') + '</div>';
  const organization = user.role === 'organization';
  const canManagePlaces = organization || user.isAdmin;
  return '<div class="profile-layout"><section class="surface account-summary"><span class="avatar big">' + esc(user.name[0]?.toUpperCase()) +
    '</span><h1>' + tx(lang, 'account') + '</h1><strong>' + esc(user.name) + '</strong><p>' + esc(user.email) +
    '</p><span class="tag">' + tx(lang, user.role) + '</span>' + (user.isAdmin ? '<span class="tag">' + tx(lang, 'admin') + '</span>' : '') +
    (state.demoMode ? demoViewPanel(lang, state.demoView) : '') +
    '<button class="button secondary" data-action="logout">' + tx(lang, 'signOut') +
    '</button></section><div><form class="surface profile-form" data-form="profile"><h2>' + tx(lang, 'needs') + '</h2><p>' + tx(lang, 'needsText') +
    '</p><label><span>' + tx(lang, organization ? 'orgName' : 'name') + '</span><input name="name" value="' + esc(user.name) +
    '" maxlength="90" required autocomplete="name"></label><label><span>' + tx(lang, 'minWidth') + '</span><input name="width" type="number" min="40" max="300" inputmode="numeric" value="' +
    esc(user.needs.width || '') + '" aria-label="' + tx(lang, 'minWidth') + '" aria-describedby="width-hint"><small id="width-hint">' + tx(lang, 'widthHint') + '</small></label>' +
    rampLimitField(lang, user.needs, 'profile-ramp-hint') +
    checks(lang, user.needs, needs) + errorSlot() + '<button class="button primary">' + tx(lang, 'save') + '</button></form>' +
    (user.isAdmin ? adminPanel(lang, state.organizationCodes, state.demoMode) : '') + accountMethods(state) + (canManagePlaces ? '<section class="surface profile-org"><h2>' + tx(lang, 'orgAction') + '</h2><p>' + tx(lang, 'chooseOrgPlace') +
      '</p><a class="button secondary" href="#/map">' + icon('map', 18) + tx(lang, 'explore') + '</a></section>' : '') + '</div></div>';
}

function passwordField(lang, fresh, minimum) {
  const label = tx(lang, fresh ? 'newPassword' : 'password');
  return '<div class="password-field"><label for="account-password">' + label + '</label>' +
    (fresh ? '<small id="account-password-hint">' + tx(lang, minimum === 12 ? 'passwordLength' : 'localPasswordLength') + '</small>' : '') +
    '<div><input id="account-password" name="password" type="password" required maxlength="128" ' +
    (fresh ? 'minlength="' + minimum + '" aria-describedby="account-password-hint" ' : '') +
    'autocomplete="' + (fresh ? 'new-password' : 'current-password') + '"><button type="button" class="text-button" data-action="toggle-password">' +
    tx(lang, 'showPassword') + '</button></div></div>';
}

function auth({ lang, modal, hosted, identity, user }) {
  const registration = modal.type === 'register';
  const providerProfile = modal.type === 'chatgpt-register';
  const addPassword = modal.type === 'account-password';
  const collectProfile = registration || providerProfile;
  const role = modal.role || 'visitor';
  const title = providerProfile ? 'createProfile' : addPassword ? 'addPassword' : registration ? 'register' : hosted ? 'emailSignIn' : 'signIn';
  return '<h2 id="modal-title">' + tx(lang, title) + '</h2>' +
    (addPassword ? '<p>' + esc(user.email) + '</p>' : providerProfile ? '<p>' + tx(lang, 'createProfileHint') + '</p>' : '') +
    '<form class="auth-form" data-form="' + modal.type + '">' +
    (collectProfile ? '<fieldset class="role-options"><legend>' + tx(lang, 'role') + '</legend>' + ['visitor', 'organization'].map(value =>
      '<label><input type="radio" name="role" value="' + value + '"' + checked(role === value) + '><span><strong>' + tx(lang, value) +
      '</strong><small>' + tx(lang, value === 'visitor' ? 'visitorIntro' : 'orgIntro') + '</small></span></label>').join('') +
      '</fieldset><label><span>' + tx(lang, 'orgName') + '</span><input name="name" value="' + esc(providerProfile ? identity?.name : '') +
      '" required maxlength="90" autocomplete="name"></label>' : '') +
    (providerProfile || addPassword ? '' : '<label><span>' + tx(lang, 'email') +
      '</span><input name="email" type="email" required maxlength="250" autocomplete="username" autocapitalize="none" spellcheck="false"></label>') +
    (providerProfile ? '' : passwordField(lang, registration || addPassword, hosted ? 12 : 8)) + errorSlot() +
    '<button class="button primary">' + tx(lang, addPassword ? 'save' : title) + '</button></form>' +
    (providerProfile || addPassword ? '' : '<button class="text-button auth-switch" data-action="' + (registration ? 'login' : 'register') +
      '">' + tx(lang, registration ? 'signIn' : 'register') + '</button>' +
      (hosted ? '<div class="auth-other"><span>' + tx(lang, 'authOr') + '</span>' + chatGPTOption(lang, identity, modal.role) + '</div>' : ''));
}

function report({ lang, place }) {
  const edges = place.plan?.edges || [];
  return '<h2 id="modal-title">' + tx(lang, 'report') + '</h2><p>' + tx(lang, 'reportHint') +
    '</p><form data-form="report">' + (edges.length ? '<label><span>' + tx(lang, 'placeOnPlan') + '</span><select name="edgeId" aria-label="' + tx(lang, 'placeOnPlan') + '"><option value="">' +
    tx(lang, 'otherLocation') + '</option>' + edges.map(edge => '<option value="' + esc(edge.id) + '">' + esc(edgeName(place, edge, lang)) +
    '</option>').join('') + '</select></label>' : '') + '<label data-report-location><span>' + tx(lang, 'location') +
    '</span><input name="location" maxlength="160" required></label><label><span>' + tx(lang, 'description') +
    '</span><textarea name="description" required maxlength="700" rows="3"></textarea></label><label><span>' +
    tx(lang, 'photo') + '</span><input type="file" name="photo" accept="image/jpeg,image/png,image/webp" aria-label="' +
    tx(lang, 'photo') + '" aria-describedby="photo-hint" required><small id="photo-hint">' + tx(lang, 'fileFormats') +
    '</small></label>' + errorSlot() + '<button class="button primary">' + tx(lang, 'send') + '</button></form>';
}

function organizationCode({ lang, modal }) {
  const { place } = modal;
  return '<h2 id="modal-title">' + tx(lang, 'issueClaimCode') + '</h2><p><strong>' + lx(lang, place.title) + '</strong>' +
    (place.address ? '<br>' + lx(lang, place.address) : '') + '</p><p>' + tx(lang, 'issueClaimHelp') +
    '</p><form data-form="issue-claim-code"><label><span>' + tx(lang, 'organizationEmail') +
    '</span><input name="email" type="email" maxlength="250" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>' +
    errorSlot() + '<button class="button primary">' + tx(lang, 'generateClaimCode') + '</button>' +
    '<div class="claim-code-result" hidden><label><span>' + tx(lang, 'claimCode') +
    '</span><input type="text" data-issued-code readonly autocomplete="off" spellcheck="false"></label>' +
    '<button type="button" class="button secondary" data-action="copy-claim-code">' + tx(lang, 'copyClaimCode') +
    '</button><p data-code-status role="status"></p></div></form>';
}

function planQrDialog(lang, { place, qr, error }) {
  const heading = '<h2 id="modal-title">' + tx(lang, 'planQr') + '</h2>';
  if (error) return heading + '<p role="alert">' + tx(lang, error) + '</p>';
  if (!qr) return heading + '<p role="status">' + tx(lang, 'loading') + '</p>';
  const image = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(qr.svg);
  const download = '/api/place/' + encodeURIComponent(place.id) + '/plan-qr?download=1';
  return heading + '<div class="qr-poster"><h3>' + lx(lang, place.title) + '</h3>' +
    (place.address ? '<p>' + lx(lang, place.address) + '</p>' : '') + '<p>' + tx(lang, 'scanFloorPlan') + '</p>' +
    '<img src="' + esc(image) + '" width="232" height="232" alt="' + tx(lang, 'planQr') + '">' +
    '<p class="qr-print-url">' + esc(qr.url) + '</p></div>' +
    '<div class="qr-actions"><a class="button secondary" href="' + download + '">' +
      tx(lang, 'downloadQr') + '</a><button type="button" class="button primary" data-action="print-plan-qr">' + tx(lang, 'printQr') + '</button></div>' +
    '<div class="qr-link"><label for="public-plan-url">' + tx(lang, 'publicPlanLink') + '</label><input id="public-plan-url" type="url" value="' +
    esc(qr.url) + '" readonly data-plan-qr-link><div class="qr-actions">' +
    '<button type="button" class="button secondary" data-action="copy-plan-link">' + tx(lang, 'copyPlanLink') + '</button>' +
    '<a class="button secondary" href="' + esc(qr.url) + '" target="_blank" rel="noopener">' + tx(lang, 'openPublicPlan') + '</a></div>' +
    '<p data-qr-status role="status"></p></div>';
}

export function modalBody(state) {
  const { lang, modal } = state;
  const close = '<button type="button" class="icon-button modal-close" data-action="modal-close" aria-label="' + tx(lang, 'close') + '">' + icon('close', 20) + '</button>';
  const content = modal.type === 'about'
    ? '<h2 id="modal-title">' + tx(lang, 'about') + '</h2><p>' + tx(lang, 'aboutText') + '</p>'
    : modal.type === 'report' ? report(state)
      : modal.type === 'issue-claim-code' ? organizationCode(state)
        : modal.type === 'plan-qr' ? planQrDialog(lang, modal)
          : modal.type === 'plan-photo' ? '<h2 id="modal-title">' + esc(modal.title) + '</h2><img class="plan-photo-full" src="' +
          esc(modal.photo) + '" alt="' + esc(modal.title) + '">' : auth(state);
  return close + content;
}
