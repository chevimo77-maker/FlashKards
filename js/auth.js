// Supabase accounts: email and password, with email confirmation and password reset.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

export const configured = Boolean(SUPABASE_URL && SUPABASE_KEY && globalThis.supabase?.createClient);

export const client = configured
  ? globalThis.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: {
      // PKCE puts ?code= in the query string, so it does not clash with the #/ router.
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })
  : null;

/** Where confirmation and password reset emails send the user back to. */
export const appURL = () => location.origin + location.pathname;

const messages = {
  'Invalid login credentials': 'Wrong email or password.',
  'Email not confirmed': 'Confirm your email first: open the link we sent you.',
  'User already registered': 'There is already an account with this email. Sign in instead.',
};

export function friendlyError(error) {
  const msg = error?.message || String(error);
  if (/fetch|network/i.test(msg)) return 'No connection. Check your internet and try again.';
  return messages[msg] || msg;
}

export async function signIn(email, password) {
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(friendlyError(error));
}

/** Returns true when the account still needs email confirmation. */
export async function signUp(email, password) {
  const { data, error } = await client.auth.signUp({ email, password, options: { emailRedirectTo: appURL() } });
  if (error) throw new Error(friendlyError(error));
  // With email enumeration protection, an existing address comes back as a user without identities.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error(messages['User already registered']);
  }
  return !data.session;
}

export async function sendReset(email) {
  const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: appURL() });
  if (error) throw new Error(friendlyError(error));
}

export async function setPassword(password) {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new Error(friendlyError(error));
}

export async function signOut() {
  await client.auth.signOut();
}

export async function saveName(name) {
  await client.auth.updateUser({ data: { name } });
}
