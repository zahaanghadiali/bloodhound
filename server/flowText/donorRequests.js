// Edit the message wording here. Functions insert runtime details into messages.
// Keep parameter names and template expressions intact when changing the copy.
module.exports = {
  existingSearch: 'You already have a search in progress. Say "stop searching" to cancel it before starting a new one.',

  pendingRequestPrompt: 'You have another request waiting — can you help?',

  petLabel: (p) => `${p.species === 'dog' ? '🐶' : '🐱'} ${p.name || 'Unnamed'}`,

  petSelectionPrompt: (prefix) => `${prefix ? `${prefix}\n\n` : ''}Which pet will be donating?\n\nType "cancel" to back out.`,

  petListButton: 'View Pets',

  inactiveRequest: "That request isn't active anymore — thanks anyway! 🐾",

  declinedResponse: 'No worries — thanks for letting us know.',

  noEligiblePets: "Looks like you don't have an eligible pet for this one right now.",

  singlePetAccepted: (eligiblePets) => `Thank you 🐾 We've shared ${eligiblePets[0].name || 'your pet'}'s details with the searcher — they'll reach out directly.`,

  responsePrompt: 'Can you help? Please tap a button below.',

  searchNotFound: "Couldn't find that search.",

  searchAlreadyClosed: 'That search is already closed.',

  searchStopped: 'Search stopped. 🐾',

  searchingLabel: '🔍 Searching',

  awaitingConfirmationLabel: '🕓 Awaiting your input',

  unlimitedSearchLabel: '🔍 Searching (unlimited)',

  stoppedLabel: '🛑 Stopped',

  expiredLabel: '⌛ Expired (no response)',

  textSearchArea: (r) => `in ${r.locationText || 'your area'}`,

  radiusSearchArea: (r) => `near ${r.locationText || 'your area'}`,

  radiusSummary: (r) => ` (${r.currentRadiusKm}/${r.maxRadiusKm}km)`,

  dogEmoji: '🐶',

  catEmoji: '🐱',

  acceptedDonorRow: (a) => `   ✅ ${a.pet?.name || 'Pet'} ${a.pet?.species === 'dog' ? '🐶' : '🐱'} — 👤 ${a.owner?.name || 'Unknown'} 📞 ${a.owner?.phone || 'N/A'}`,

  stopSearchLabel: '🛑 Stop this search',

  pendingLabel: '🕓 Pending',

  acceptedLabel: '✅ Accepted',

  declinedLabel: '🙅 Declined',

  requestHeader: (r) => `${r.species === 'dog' ? '🐶' : '🐱'} donor request near ${r.locationText || 'nearby'}`,

  unnamedPet: 'your pet',

  searcherContact: (r) => `👤 ${r.searcher?.name || 'Unknown'}  📞 ${r.searcher?.phone || 'N/A'}`,

  acceptLabel: '✅ I can help',

  declineLabel: '🙅 Not this time',

  noSearches: "You haven't started any donor searches yet.",

  searchesHeading: (list) => `Your donor searches (${list.length}):`,

  morePrompt: 'Want to see more?',

  loadMoreLabel: '➡️ Load more',

  noRequests: "You haven't been asked to help with any donor requests yet.",

  requestsHeading: (list) => `Your donor requests (${list.length}):`,

  selectionCancelled: 'Okay, cancelled — that request is still waiting if you change your mind.',

  invalidPetSelection: "Sorry, I didn't catch which pet.",

  petAccepted: (pet) => `Thank you 🐾 We've shared ${pet.name || 'your pet'}'s details with the searcher — they'll reach out directly.`,

  unlimitedPrompt: 'Want us to keep looking with no distance limit?',

  inactiveSearch: "That search isn't active anymore.",

  searchExpanded: "Expanding the search to an unlimited range 🐾 We'll let you know the moment someone says yes.",

  searchDeclined: 'No problem — search stopped. Say "find a pet blood donor" any time to start a new one.',

  continueSearchLabel: '✅ Yes, keep looking',

  stopSearchingLabel: '❌ No, stop searching',

  donorNotification: (searcher, request) => `🚨 ${searcher.name || 'A Bloodhound user'} nearby needs a ${request.species} blood donor` +
    `${request.locationText ? ` (near ${request.locationText})` : ''}.\n` +
    `👤 ${searcher.name || 'Unknown'}  📞 ${searcher.phone || 'N/A'}\n\n` +
    `Can one of your pets help?`,

  defaultArea: 'your area',

  radiusDonorsNotified: (notified, request, area) => `We've reached out to ${notified} donor${notified === 1 ? '' : 's'} within ${request.currentRadiusKm}km of ${area}.`,

  noRadiusDonors: (request, area, config) => `No donors within ${request.currentRadiusKm}km of ${area} yet — we'll widen the search automatically every ${config.expansionIntervalMinutes} minutes.`,

  searchStarted: (reachedOut) => `🐾 Search started. ${reachedOut}\nWe'll message you the moment someone says yes. Say "my searches" any time to check status, or "stop searching" to end it.`,

  textDonorsNotified: (notified, locationText) => `We've reached out to ${notified} donor${notified === 1 ? '' : 's'} in ${locationText}.`,

  noTextDonors: (locationText) => `No donors in ${locationText} yet — we'll keep checking as new ones register.`,

  radiusLimitReached: (request) => `We haven't found a donor within ${request.maxRadiusKm}km yet. ` +
    `Want us to keep looking with no distance limit?`,

  bloodTypeDetails: (pet) => ` 🩸 ${pet.bloodType.value}`,

  donorAcceptedNotification: (pet, speciesEmoji, request, bloodType, owner) => `🎉 Good news — a donor said yes!\n` +
    `${pet?.name || 'Their pet'} ${speciesEmoji(pet?.species || request.species)}${bloodType}\n` +
    `👤 ${owner?.name || 'Unknown'}  📞 ${owner?.phone || 'N/A'}\n\n` +
    `We'll keep the search running for backups — say "stop searching" once you're sorted.`,
};
