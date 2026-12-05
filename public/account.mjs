import { needs } from './routing.mjs';
import { tx, esc, icon, checked, errorSlot } from './ui.mjs';
import { edgeName } from './place.mjs';

export function checks(lang, values, keys, prefix = '') {
  return '<div class="feature-checks">' + keys.map(key => '<label class="feature-check"><input type="checkbox" name="' + prefix + key +
    '"' + checked(Array.isArray(values) ? values.includes(key) : values?.[key]) + '><span>' + tx(lang, key) + '</span></label>').join('') + '</div>';
}

export function profilePage({ lang, user, hosted, identity }) {
  if (!user) return '<div class="surface auth-intro"><span class="place-icon mint">' + icon('user', 27) + '</span><h1>' +
    tx(lang, 'accountTitle') + '</h1><p>' + tx(lang, hosted && identity ? 'createProfileHint' : 'signInIntro') +
    '</p><div class="inline-actions">' + (hosted ? (identity
      ? '<button class="button primary" data-action="register">' + tx(lang, 'createProfile') + '</button>'
      : '<a class="button primary" href="/signin-with-chatgpt?return_to=%2F%23%2Fprofile" target="_top">' + tx(lang, 'chatgptSignIn') + '</a>')
      : '<button class="button primary" data-action="login">' + tx(lang, 'signIn') +
      '</button><button class="button secondary" data-action="register">' + tx(lang, 'register') + '</button>') + '</div></div>';
  const organization = user.role === 'organization';
  return '<div class="profile-layout"><section class="surface account-summary"><span class="avatar big">' + esc(user.name[0]?.toUpperCase()) +
    '</span><h1>' + tx(lang, 'account') + '</h1><strong>' + esc(user.name) + '</strong><p>' + esc(user.email) +
    '</p><span class="tag">' + tx(lang, user.role) + '</span><button class="button secondary" data-action="logout">' + tx(lang, 'signOut') +
    '</button></section><div><form class="surface profile-form" data-form="profile"><h2>' + tx(lang, 'needs') + '</h2><p>' + tx(lang, 'needsText') +
    '</p><label><span>' + tx(lang, organization ? 'orgName' : 'name') + '</span><input name="name" value="' + esc(user.name) +
    '" maxlength="90" required autocomplete="name"></label><label><span>' + tx(lang, 'minWidth') + '</span><input name="width" type="number" min="40" max="300" inputmode="numeric" value="' +
    esc(user.needs.width || '') + '" aria-label="' + tx(lang, 'minWidth') + '" aria-describedby="width-hint"><small id="width-hint">' + tx(lang, 'widthHint') + '</small></label>' +
    checks(lang, user.needs, needs) + errorSlot() + '<button class="button primary">' + tx(lang, 'save') + '</button></form>' +
    (organization ? '<section class="surface profile-org"><h2>' + tx(lang, 'orgAction') + '</h2><p>' + tx(lang, 'chooseOrgPlace') +
      '</p><a class="button secondary" href="#/map">' + icon('map', 18) + tx(lang, 'explore') + '</a></section>' : '') + '</div></div>';
}

function auth({ lang, modal, hosted, identity }) {
  const register = modal.type === 'register';
  const role = modal.role || 'visitor';
  return '<h2 id="modal-title">' + tx(lang, hosted ? 'createProfile' : register ? 'register' : 'signIn') + '</h2>' +
    (!register ? '<p>' + tx(lang, 'signInIntro') + '</p>' : '') + '<form data-form="' + modal.type + '">' +
    (register ? '<fieldset class="role-options"><legend>' + tx(lang, 'role') + '</legend>' + ['visitor', 'organization'].map(value =>
      '<label><input type="radio" name="role" value="' + value + '"' + checked(role === value) + '><span><strong>' + tx(lang, value) +
      '</strong><small>' + tx(lang, value === 'visitor' ? 'visitorIntro' : 'orgIntro') + '</small></span></label>').join('') +
      '</fieldset><label><span>' + tx(lang, 'orgName') + '</span><input name="name" value="' + esc(identity?.name) +
      '" required maxlength="90" autocomplete="name"></label>' : '') +
    (hosted ? '' : '<label><span>' + tx(lang, 'email') + '</span><input name="email" type="email" required maxlength="250" autocomplete="email"></label>' +
    '<label><span>' + tx(lang, 'password') + '</span><input name="password" type="password" required minlength="8" maxlength="128" autocomplete="' +
    (register ? 'new-password' : 'current-password') + '"></label>') + errorSlot() + '<button class="button primary">' +
    tx(lang, hosted ? 'createProfile' : register ? 'register' : 'signIn') + '</button></form>' + (hosted ? '' :
    '<button class="text-button" data-action="' + (register ? 'login' : 'register') + '">' + tx(lang, register ? 'signIn' : 'register') + '</button>');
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

export function modalBody(state) {
  const { lang, modal } = state;
  const close = '<button type="button" class="icon-button modal-close" data-action="modal-close" aria-label="' + tx(lang, 'close') + '">' + icon('close', 20) + '</button>';
  const content = modal.type === 'about'
    ? '<h2 id="modal-title">' + tx(lang, 'about') + '</h2><p>' + tx(lang, 'aboutText') + '</p>'
    : modal.type === 'report' ? report(state) : auth(state);
  return close + content;
}
