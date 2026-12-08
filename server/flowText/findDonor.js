// Edit the message wording here. Functions insert runtime details into messages.
// Keep parameter names and template expressions intact when changing the copy.
module.exports = {
  radius10Label: 'Within 10 km',

  radius25Label: 'Within 25 km',

  radius50Label: 'Within 50 km',

  radius100Label: 'Within 100 km',

  dogEmoji: '🐶',

  catEmoji: '🐱',

  petLabel: (speciesEmoji, p) => `${speciesEmoji(p.species)} ${p.name}`,

  petListButton: 'View Pets',

  petPrompt: 'Which of your pets needs a donor?',

  savedLocationLabel: '📍 Saved location',

  newLocationLabel: '🗺️ New location',

  locationChoicePrompt: (pet) => `Where should we look for a donor for ${pet?.name || 'your pet'}?\n` +
    `📍 Saved location — ${pet?.location?.text || 'the one on their profile'}\n` +
    '🗺️ New location — just for this search, their profile stays as it is',

  dogLabel: '🐶 Dog',

  catLabel: '🐱 Cat',

  speciesPrompt: "Who's this for?\n🐶 Dog\n🐱 Cat",

  locationPrompt: 'Where should we look?\nShare your location 📍 or pick your city from the list for a radius search that widens automatically — or just type a city/area name (e.g. "Bandra, Mumbai") for a simple search, handy if you\'re sharing this with someone who hasn\'t shared their pin.',

  maxRadiusPrompt: "We'll start with a small radius and widen it automatically every few minutes if nobody's replied yet. How far should we go at most before checking in with you?",

  parentNamePrompt: "Last thing — donors will see this so they know who's asking. What's your name?",

  parentPhonePrompt: 'And your phone number (with country code, e.g. +91 98765 43210), so a donor who says yes can reach you? 📞',

  devCodeHint: (devCode) => ` 🧪 Dev mode — your code is ${devCode}`,

  phoneCodeSent: (maskPhone, target, hint) => `We just texted a 6-digit code to ${maskPhone(target)}.${hint}`,

  otpPrompt: 'Enter the code below, or type "resend" if it doesn\'t arrive.',

  openingMessage: 'Sniffing out matches near you 🐾',
};
