import 'server-only';

/**
 * Sends a one-time password to the student.
 *
 * For now codes are printed in the terminal running the site. To send real
 * messages, replace the body of this function with a call to an SMS / email
 * provider (for example MSG91 for SMS, Resend for email), using keys from
 * environment variables. Production builds refuse to start a login until
 * this is done, so codes are never silently lost.
 */
export async function deliverOtp({ channel, via, identifier, code }) {
  if (process.env.NODE_ENV === 'production' && process.env.OTP_DELIVERY !== 'console') {
    throw new Error('OTP delivery is not configured. See src/server/otp-delivery.js.');
  }
  const how = channel === 'email' ? 'email' : via === 'whatsapp' ? 'WhatsApp' : 'SMS';
  console.log(`\n[OTP] ${how} to ${identifier}: ${code}  (valid for 10 minutes)\n`);
}
