// Edit the message wording here. Functions insert runtime details into messages.
// Keep parameter names and template expressions intact when changing the copy.
module.exports = {
  alreadyAtStart: "You're already at the start of this section.",

  openingMessage: 'Hey, we’re Bloodhound 🐾\n' +
    'We help you find blood donors for your pets\n' +
    '(Can’t help you find those lost keys though)\n\n' +
    'One quick thing before we begin: by continuing, you agree to our Terms of Use & Privacy Policy.',

  findDonorLabel: '🐶 Find a pet blood donor',

  findDonorShortLabel: '🐶 Find a donor',

  registerDonorLabel: '❤️ Register your pet as a blood donor',

  registerDonorShortLabel: '❤️ Register as donor',

  uploadRecordsLabel: '📎 Upload medical records',

  uploadRecordsShortLabel: '📎 Upload records',

  viewRecordsLabel: '📂 View medical records',

  mySearchesLabel: '🔍 My searches',

  myRequestsLabel: '📨 My requests',

  menuPrompt: 'What would you like to do?\n🐶 Find a pet blood donor\n❤️ Register your pet as a blood donor\n📎 Upload medical records\n📂 View medical records\n🔍 My searches\n📨 My requests',

  helpMessage: 'You can say:\n' +
    '• "back" — redo the last answer\n' +
    '• "restart" — go back to the main menu\n' +
    '• "cancel" — stop what you’re doing\n' +
    '• "pause" / "resume" — toggle your pet’s donor visibility (pick which pet, if you have more than one)\n' +
    '• "delete" — remove your donor profile\n' +
    '• "stop searching" — end an in-progress donor search\n' +
    '• "my requests" — see donor requests you\'ve been asked about\n' +
    '• "my searches" — check the status of searches you\'ve started',

  menuQuestion: 'What would you like to do?',

  whatsappOpening: (OPENING_MESSAGE) => `${OPENING_MESSAGE}\n\nWhat would you like to do?`,

  donorProfileNotFound: "We couldn't find a donor profile for you yet.",

  profilePaused: (pets) => `Done — ${pets[0].name || 'your pet'}'s donor profile is paused and hidden from search. Send "resume" any time to turn it back on.`,

  pausePetRow: (i, p) => `${i + 1}. ${p.name || 'Unnamed'} ${p.species === 'dog' ? '🐶' : '🐱'} — currently ${p.donorStatus}`,

  pauseSelectionPrompt: (petList) => `You've got a few pets registered. Which ones should we pause?\n${petList}\n\nReply with numbers (e.g. "1,3"), or "all". Type "cancel" to back out.`,

  profileResumed: 'Welcome back! Your donor profile is active again. 🐾',

  profileDeleted: "Your donor profile has been deleted and won't show up in searches. Sorry to see you go. 🐾",

  noActiveSearch: "You don't have a donor search running right now.",

  searchStopped: 'Search stopped. Say "find a pet blood donor" any time to start a new one. 🐾',

  unrecognisedInput: "Sorry, I didn't catch that.",

  cancelled: 'Okay, cancelled.',

  invalidPauseSelection: 'Please reply with numbers from the list (e.g. "1,3"), or "all". Type "cancel" to back out.',

  unnamedPet: 'Unnamed',

  profilesPaused: (names) => `Done — paused: ${names}. Send "resume" any time to turn them back on.`,

  profileNotFound: "We couldn't find a profile for you yet.",
};
