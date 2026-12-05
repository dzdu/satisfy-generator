/* TikTok OAuth redirect target: shows the one-time code so the owner can paste it into the connect workflow.
   Runs no telemetry and sends nothing; the code is removed from the address bar right away. */
const q = new URLSearchParams(location.search);
const code = q.get('code');
const error = q.get('error_description') || q.get('error');
history.replaceState(null, '', location.pathname);
const msg = document.getElementById('msg');
if (code) {
  msg.textContent = `Authorized (state: ${q.get('state') || 'none'}). Your one-time code:`;
  const box = document.getElementById('code');
  box.textContent = code;
  box.hidden = false;
  const btn = document.getElementById('copy');
  btn.hidden = false;
  btn.onclick = async () => {
    await navigator.clipboard.writeText(code);
    btn.textContent = 'Copied';
  };
} else {
  msg.textContent = error ? `TikTok returned an error: ${error}` : 'No authorization code in the address.';
}
