/**
 * Connects the Login screen to the backend: "Send OTP", "Resend",
 * "Get OTP on WhatsApp" and "Verify and continue" call the auth API.
 * Google and DigiLocker sign-in need their own credentials and are not set up yet.
 */
import { request, signedIn } from '@/lib/session';
import { toast } from '@/lib/toast';

function nextPath() {
  const next = new URLSearchParams(window.location.search).get('next') || '';
  return next.startsWith('/') && !next.startsWith('//') ? next : '/dashboard';
}

export default function override(Login) {
  const baseVals = Login.prototype.renderVals;

  Login.prototype.renderVals = function renderVals() {
    const v = baseVals.call(this);
    const s = this.state;
    const channel = s.method === 'email' ? 'email' : 'mobile';
    const identifier = channel === 'email' ? s.email || '' : s.mobile || '';

    const send = async (via) => {
      if (this._busy) return;
      this._busy = true;
      try {
        await request('/api/auth/otp', { channel, identifier, via });
        this.setState({ otpSent: true, otp: '', channel: via });
        this._startTimer();
      } catch (e) {
        toast(e.message, 'error');
      } finally {
        this._busy = false;
      }
    };
    v.sendOtp = () => send('sms');
    v.resend = () => send('sms');
    v.viaWhatsapp = () => send('whatsapp');

    // Every "continue" link on the screen used the design's fake sign-in.
    v.signIn = async (e) => {
      e?.preventDefault?.();
      const label = e?.currentTarget?.textContent || '';
      if (/google|digilocker/i.test(label)) {
        toast('Google and DigiLocker sign-in are not set up yet. Please use OTP.', 'error');
        return;
      }
      if (this._busy) return;
      this._busy = true;
      try {
        const { user } = await request('/api/auth/verify', { channel, identifier, code: s.otp });
        signedIn(user);
        window.location.assign(nextPath());
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        this._busy = false;
      }
    };
    return v;
  };
}
