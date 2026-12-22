import test from 'node:test';
import assert from 'node:assert/strict';
import {
  claimFirstRunAdmin,
  getAppModeForRequest,
  getAuthStatus,
  hashPasswordScrypt,
  resetClaimedAdminForTests,
  signSessionToken,
  verifyPasswordScrypt,
  verifySessionToken,
  verifyTeamCredentials,
} from './teamAuthServer';

test('scrypt password hashing verifies matching password and rejects wrong password', () => {
  const { saltHex, hashHex } = hashPasswordScrypt('secret-pass-99');
  assert.equal(verifyPasswordScrypt('secret-pass-99', saltHex, hashHex), true);
  assert.equal(verifyPasswordScrypt('wrong-pass', saltHex, hashHex), false);
});

test('first-run admin claim works once, locks afterwards, and verifies credentials', () => {
  const prevUser = process.env.ADMIN_USERNAME;
  const prevPass = process.env.ADMIN_PASSWORD;
  const prevHash = process.env.ADMIN_PASSWORD_HASH;
  delete process.env.ADMIN_USERNAME;
  delete process.env.ADMIN_PASSWORD;
  delete process.env.ADMIN_PASSWORD_HASH;
  resetClaimedAdminForTests();

  try {
    assert.equal(getAuthStatus().needsSetup, true);

    const bad = claimFirstRunAdmin('ab', '123');
    assert.equal(bad.ok, false);

    const claimed = claimFirstRunAdmin('teamlead', 'mypassword99');
    assert.equal(claimed.ok, true);
    assert.equal(getAuthStatus().needsSetup, false);

    const secondClaim = claimFirstRunAdmin('attacker', 'hack1234');
    assert.equal(secondClaim.ok, false);
    if (!secondClaim.ok) {
      assert.equal(secondClaim.status, 409);
    }

    const validLogin = verifyTeamCredentials('teamlead', 'mypassword99');
    assert.equal(validLogin.ok, true);

    const invalidLogin = verifyTeamCredentials('teamlead', 'wrongpass');
    assert.equal(invalidLogin.ok, false);
  } finally {
    resetClaimedAdminForTests();
    if (prevUser !== undefined) process.env.ADMIN_USERNAME = prevUser;
    if (prevPass !== undefined) process.env.ADMIN_PASSWORD = prevPass;
    if (prevHash !== undefined) process.env.ADMIN_PASSWORD_HASH = prevHash;
  }
});

test('env credentials override claimed admin and session tokens verify cleanly', () => {
  const prevUser = process.env.ADMIN_USERNAME;
  const prevPass = process.env.ADMIN_PASSWORD;
  process.env.ADMIN_USERNAME = 'env_admin';
  process.env.ADMIN_PASSWORD = 'env_password_123';

  try {
    assert.equal(getAuthStatus().configured, true);
    assert.equal(getAuthStatus().needsSetup, false);
    assert.equal(verifyTeamCredentials('env_admin', 'env_password_123').ok, true);
    assert.equal(verifyTeamCredentials('env_admin', 'wrong').ok, false);

    const { token } = signSessionToken('env_admin', 60_000);
    const verified = verifySessionToken(`Bearer ${token}`);
    assert.ok(verified);
    assert.equal(verified.sub, 'env_admin');

    assert.equal(verifySessionToken(`Bearer ${token}tampered`), null);
    assert.equal(verifySessionToken(token), null);

    const expired = signSessionToken('env_admin', -1000);
    assert.equal(verifySessionToken(`Bearer ${expired.token}`), null);
  } finally {
    if (prevUser !== undefined) process.env.ADMIN_USERNAME = prevUser;
    else delete process.env.ADMIN_USERNAME;
    if (prevPass !== undefined) process.env.ADMIN_PASSWORD = prevPass;
    else delete process.env.ADMIN_PASSWORD;
  }
});

test('getAuthStatus detects Vercel environment without configured admin credentials', () => {
  const prevVercel = process.env.VERCEL;
  const prevUser = process.env.ADMIN_USERNAME;
  const prevPass = process.env.ADMIN_PASSWORD;
  process.env.VERCEL = '1';
  delete process.env.ADMIN_USERNAME;
  delete process.env.ADMIN_PASSWORD;

  try {
    const missingStatus = getAuthStatus();
    assert.equal(missingStatus.needsEnvConfig, true);
    assert.equal(missingStatus.needsSetup, false);

    process.env.ADMIN_USERNAME = 'adminji';
    process.env.ADMIN_PASSWORD = 'password123';
    const readyStatus = getAuthStatus();
    assert.equal(readyStatus.needsEnvConfig, false);
    assert.equal(readyStatus.configured, true);
  } finally {
    if (prevVercel !== undefined) process.env.VERCEL = prevVercel;
    else delete process.env.VERCEL;
    if (prevUser !== undefined) process.env.ADMIN_USERNAME = prevUser;
    else delete process.env.ADMIN_USERNAME;
    if (prevPass !== undefined) process.env.ADMIN_PASSWORD = prevPass;
    else delete process.env.ADMIN_PASSWORD;
  }
});

test('getAppModeForRequest routes chat.gnkedu.online to team and notes.gnkedu.online to student', () => {
  const prevTeam = process.env.TEAM_DOMAINS;
  const prevStudent = process.env.STUDENT_DOMAINS;
  process.env.TEAM_DOMAINS = 'chat.gnkedu.online';
  process.env.STUDENT_DOMAINS = 'notes.gnkedu.online';

  try {
    const teamReq = { headers: { host: 'chat.gnkedu.online' } } as any;
    const studentReq = { headers: { 'x-forwarded-host': 'notes.gnkedu.online' } } as any;
    assert.equal(getAppModeForRequest(teamReq), 'team');
    assert.equal(getAppModeForRequest(studentReq), 'student');
    assert.equal(getAuthStatus(teamReq).studentAppUrl, 'https://notes.gnkedu.online');
  } finally {
    if (prevTeam !== undefined) process.env.TEAM_DOMAINS = prevTeam;
    else delete process.env.TEAM_DOMAINS;
    if (prevStudent !== undefined) process.env.STUDENT_DOMAINS = prevStudent;
    else delete process.env.STUDENT_DOMAINS;
  }
});
