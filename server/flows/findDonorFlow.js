const findDonorText = require('../flowText/findDonor');
const otpService = require('../services/otpService');
const { maskPhone } = require('../utils/mask');

const MAX_RADIUS_OPTIONS = [
  { value: 10, label: findDonorText.radius10Label, keywords: ['10'] },
  { value: 25, label: findDonorText.radius25Label, keywords: ['25'] },
  { value: 50, label: findDonorText.radius50Label, keywords: ['50'] },
  { value: 100, label: findDonorText.radius100Label, keywords: ['100'] },
];

/**
 * Picks the emoji shown next to a pet of a given species.
 * @param {string} species 'dog' or 'cat'.
 * @return {string} A dog emoji for dogs, a cat emoji otherwise.
 */
const speciesEmoji = (species) => (species === 'dog' ? findDonorText.dogEmoji : findDonorText.catEmoji);

/**
 * Finds the registered pet chosen in the `pet` step, from the list the flow was
 * seeded with.
 * @param {{myPets: (Array<Object>|undefined), pet: (string|undefined)}} answers
 *     Answers collected so far.
 * @return {?Object} The chosen pet, or null if none matches.
 */
function selectedPet(answers) {
  return (answers.myPets || []).find((p) => p.id === answers.pet) || null;
}

/**
 * Decides where the flow goes once the search area is settled. The name is
 * asked only if unknown, and the phone and OTP steps only if there is no
 * verified number (WhatsApp always proves it).
 * @param {Object} answers Answers collected so far.
 * @param {Object} conversation Conversation document.
 * @return {?string} Id of the next step, or null to finish the flow.
 */
function afterLocation(answers, conversation) {
  if (!answers.parentName) return 'parentName';
  return answers.parentPhoneOtp || conversation.channel === 'whatsapp' ? null : 'parentPhone';
}

const steps = [
  {
    id: 'pet',
    type: 'choice',
    options: (answers) => (answers.myPets || []).map((p) => ({ value: p.id, label: findDonorText.petLabel(speciesEmoji, p) })),
    listButton: findDonorText.petListButton,
    prompt: () => findDonorText.petPrompt,
    next: (answers) => (selectedPet(answers)?.location ? 'locationChoice' : 'location'),
  },
  {
    id: 'locationChoice',
    type: 'choice',
    options: [
      { value: 'saved', label: findDonorText.savedLocationLabel, keywords: ['saved', 'stored', 'current', 'same'] },
      { value: 'new', label: findDonorText.newLocationLabel, keywords: ['new', 'share', 'different', 'other'] },
    ],
    prompt: (answers) => {
      const pet = selectedPet(answers);
      return (
        findDonorText.locationChoicePrompt(pet)
      );
    },
    next: (answers) => (answers.locationChoice === 'saved' ? 'maxRadius' : 'location'),
  },
  {
    id: 'species',
    type: 'choice',
    options: [
      { value: 'dog', label: findDonorText.dogLabel, keywords: ['dog'] },
      { value: 'cat', label: findDonorText.catLabel, keywords: ['cat'] },
    ],
    prompt: () => findDonorText.speciesPrompt,
    next: () => 'location',
  },
  {
    id: 'location',
    type: 'location',
    prompt: () =>
      findDonorText.locationPrompt,
    next: (answers, conversation) => (answers.location?.type === 'Point' ? 'maxRadius' : afterLocation(answers, conversation)),
  },
  {
    id: 'maxRadius',
    type: 'choice',
    options: MAX_RADIUS_OPTIONS,
    prompt: () =>
      findDonorText.maxRadiusPrompt,
    next: afterLocation,
  },
  {
    id: 'parentName',
    type: 'text',
    section: 'petParent',
    prompt: () => findDonorText.parentNamePrompt,
    next: afterLocation,
  },
  {
    id: 'parentPhone',
    type: 'phone',
    section: 'petParent',
    prompt: () => findDonorText.parentPhonePrompt,
    next: () => 'parentPhoneOtp',
  },
  {
    id: 'parentPhoneOtp',
    type: 'otp',
    field: 'phone',
    sourceStepId: 'parentPhone',
    section: 'petParent',
    onEnter: async (answers, conversation) => {
      const target = answers.parentPhone;
      const { devCode } = await otpService.issueChallenge({
        channel: conversation.channel,
        externalUserId: conversation.externalUserId,
        field: 'phone',
        target,
      });
      const hint = devCode ? findDonorText.devCodeHint(devCode) : '';
      return findDonorText.phoneCodeSent(maskPhone, target, hint);
    },
    prompt: () => findDonorText.otpPrompt,
    next: () => null,
  },
];

module.exports = {
  id: 'findDonor',
  openingMessage: findDonorText.openingMessage,
  steps,
  firstStepId: 'species',
};
