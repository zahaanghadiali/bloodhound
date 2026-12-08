// Edit the message wording here. Functions insert runtime details into messages.
// Keep parameter names and template expressions intact when changing the copy.
module.exports = {
  dogLabel: '🐶 Dog',

  catLabel: '🐱 Cat',

  maleLabel: '♂️ Male',

  femaleLabel: '♀️ Female',

  speciesPrompt: 'First things first… who are we saying hello to?\n🐶 Dog\n🐱 Cat',

  sexPrompt: "Boy or girl?\n♂️ Male\n♀️ Female",

  namePrompt: "And what's this good boy/girl's name? ❤️",

  photoPrompt: 'Got a photo of them? 📸 It\'s optional — attach one, or type "skip" to use a paw icon instead.',

  dobPrompt: "When's their birthday? 🎂",

  weightPrompt: 'How much do they weigh? ⚖️ (in kg)',

  breedPrompt: "What's their breed? 🧬",

  bloodTypeKnownPrompt: 'Do you know their blood type? 🩸\n✅ Yes\n❌ No',

  bloodTypeValuePrompt: 'What blood type are they? (e.g. DEA 1.1)',

  vaccinatedPrompt: 'Just a quick health check.\nIs your pet up to date with vaccinations, deworming and preventives?\n✅ Yes\n❌ No',

  healthConditionsPrompt: 'Does your pet have any major health conditions?\n✅ No\n❌ Yes',

  healthyLabel: '✅ No',

  hasConditionsLabel: '❌ Yes',

  healthConditionsNotesPrompt: 'Please briefly describe the condition(s), so we can pass this on to a potential match.',

  parentNamePrompt: "Now, tell us about their favourite human.\nWhat's your name?",

  parentPhonePrompt: 'Phone number, with country code (e.g. +91 98765 43210)? 📞',

  devCodeHint: (devCode) => ` 🧪 Dev mode — your code is ${devCode}`,

  phoneCodeSent: (maskPhone, target, hint) => `We just texted a 6-digit code to ${maskPhone(target)}.${hint}`,

  otpPrompt: 'Enter the code below, or type "resend" if it doesn\'t arrive.',

  parentEmailPrompt: 'Email ID?',

  emailCodeSent: (maskEmail, target, hint) => `We just emailed a 6-digit code to ${maskEmail(target)}.${hint}`,

  savedLocationLabel: '📍 Saved location',

  newLocationLabel: '🗺️ New location',

  locationChoicePrompt: (answers) => `Last one — where do you and ${answers.name || 'your pet'} live?\n` +
    `📍 Saved location — ${answers.savedLocation?.text || 'the one on your profile'}\n` +
    '🗺️ New location — this becomes the location on your profile too',

  parentLocationPrompt: 'Where do you and your pet live? 📍\nShare your location, or pick your city from the list.',

  openingMessage: "Here's to pets helping pets\nLet's add yours to the Bloodhound pack. 🐾",

  completionMessage: "Welcome to the pack. 🐾\nYour pet is now listed as a Bloodhound donor.\nIf they're a match for a pet in need, their human will be able to contact you directly.\nThank you for being part of a community that shows up for each other.\n\nSay \"my requests\" any time to see who's asked for their help.",
};
