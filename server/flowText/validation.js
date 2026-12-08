// Edit the message wording here. Functions insert runtime details into messages.
// Keep parameter names and template expressions intact when changing the copy.
module.exports = {
  yesLabel: '✅ Yes',

  noLabel: '❌ No',

  invalidChoice: (step) => `Please choose one of: ${step.options.map((o) => o.label).join(', ')}`,

  requiredText: 'Please type a response.',

  invalidPhone: 'That doesn’t look like a valid phone number. Please try again.',

  invalidEmail: 'That doesn’t look like a valid email. Please try again.',

  photoRequired: 'Please attach a photo, or type "skip" to use a paw icon instead.',

  positiveNumberRequired: 'Please enter a positive number.',

  invalidDate: 'Please enter a date like 15/03/2022 or 2022-03-15.',

  futureDate: 'That date is in the future — please double check.',

  devCodeHint: (result) => ` 🧪 Dev mode — your code is ${result.devCode}`,

  codeResent: (mask, target, hint) => `Sent a new code to ${mask(target)}.${hint}`,

  invalidCode: 'Please enter the numeric code we sent you, or type "resend".',

  coordinatesRequired: 'Please share your location, or pick your city from the list below, so nearby matches can find you.',

  locationRequired: 'Please share your location or type your city/area.',

  resendCooldown: 'Please wait a few seconds before requesting another code.',

  noPendingCode: 'No code is pending — type "back" to re-enter and try again.',

  expiredCode: 'That code expired. Type "resend" to get a new one.',

  tooManyAttempts: 'Too many incorrect attempts. Type "resend" to get a new code.',

  incorrectCode: (remaining) => `That code doesn't match. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`,
};
