const registerDonorText = require('../flowText/registerDonor');
const otpService = require('../services/otpService');
const { maskPhone, maskEmail } = require('../utils/mask');

const SPECIES_OPTIONS = [
  { value: 'dog', label: registerDonorText.dogLabel, keywords: ['dog'] },
  { value: 'cat', label: registerDonorText.catLabel, keywords: ['cat'] },
];

const SEX_OPTIONS = [
  { value: 'male', label: registerDonorText.maleLabel, keywords: ['male', 'boy'] },
  { value: 'female', label: registerDonorText.femaleLabel, keywords: ['female', 'girl'] },
];

const OWNER_STEPS = [
  { id: 'parentName', skip: (answers) => !!answers.parentName },
  { id: 'parentPhone', skip: (answers, conversation) => !!answers.parentPhoneOtp || conversation.channel === 'whatsapp' },
  { id: 'parentEmail', skip: (answers) => !!answers.parentEmailOtp },
  { id: 'locationChoice', skip: (answers) => !answers.savedLocation },
  { id: 'parentLocation', skip: (answers) => answers.locationChoice === 'saved' },
];

/**
 * Builds a step's `next` function over the "about you" half of the flow.
 * @param {?string} afterId Id of the owner step to continue after, or null to
 *     start from the first owner step.
 * @return {function(Object, Object): ?string} Function that, given the answers
 *     and conversation, returns the id of the first later owner step that still
 *     needs asking, or null to finish the flow.
 */
function nextOwnerStep(afterId) {
  const from = afterId ? OWNER_STEPS.findIndex((s) => s.id === afterId) + 1 : 0;
  return (answers, conversation) => OWNER_STEPS.slice(from).find((s) => !s.skip(answers, conversation))?.id || null;
}

const steps = [
  {
    id: 'species',
    type: 'choice',
    options: SPECIES_OPTIONS,
    prompt: () => registerDonorText.speciesPrompt,
    next: () => 'sex',
  },
  {
    id: 'sex',
    type: 'choice',
    options: SEX_OPTIONS,
    prompt: () => registerDonorText.sexPrompt,
    next: () => 'name',
  },
  {
    id: 'name',
    type: 'text',
    prompt: () => registerDonorText.namePrompt,
    next: () => 'photo',
  },
  {
    id: 'photo',
    type: 'photo',
    prompt: () => registerDonorText.photoPrompt,
    next: () => 'dob',
  },
  {
    id: 'dob',
    type: 'date',
    prompt: () => registerDonorText.dobPrompt,
    next: () => 'weight',
  },
  {
    id: 'weight',
    type: 'number',
    prompt: () => registerDonorText.weightPrompt,
    next: () => 'breed',
  },
  {
    id: 'breed',
    type: 'text',
    prompt: () => registerDonorText.breedPrompt,
    next: () => 'bloodTypeKnown',
  },
  {
    id: 'bloodTypeKnown',
    type: 'confirm',
    prompt: () => registerDonorText.bloodTypeKnownPrompt,
    next: (answers) => (answers.bloodTypeKnown ? 'bloodTypeValue' : 'vaccinated'),
  },
  {
    id: 'bloodTypeValue',
    type: 'text',
    prompt: () => registerDonorText.bloodTypeValuePrompt,
    next: () => 'vaccinated',
  },
  {
    id: 'vaccinated',
    type: 'confirm',
    prompt: () =>
      registerDonorText.vaccinatedPrompt,
    next: () => 'healthConditions',
  },
  {
    id: 'healthConditions',
    type: 'confirm',
    prompt: () => registerDonorText.healthConditionsPrompt,
    optionsOverride: [
      { value: false, label: registerDonorText.healthyLabel, keywords: ['no', 'n'] },
      { value: true, label: registerDonorText.hasConditionsLabel, keywords: ['yes', 'y'] },
    ],
    next: (answers, conversation) => (answers.healthConditions ? 'healthConditionsNotes' : nextOwnerStep(null)(answers, conversation)),
  },
  {
    id: 'healthConditionsNotes',
    type: 'text',
    prompt: () => registerDonorText.healthConditionsNotesPrompt,
    next: nextOwnerStep(null),
  },
  {
    id: 'parentName',
    type: 'text',
    section: 'petParent',
    prompt: () => registerDonorText.parentNamePrompt,
    next: nextOwnerStep('parentName'),
  },
  {
    id: 'parentPhone',
    type: 'phone',
    section: 'petParent',
    prompt: () => registerDonorText.parentPhonePrompt,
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
      const hint = devCode ? registerDonorText.devCodeHint(devCode) : '';
      return registerDonorText.phoneCodeSent(maskPhone, target, hint);
    },
    prompt: () => registerDonorText.otpPrompt,
    next: nextOwnerStep('parentPhone'),
  },
  {
    id: 'parentEmail',
    type: 'email',
    section: 'petParent',
    prompt: () => registerDonorText.parentEmailPrompt,
    next: () => 'parentEmailOtp',
  },
  {
    id: 'parentEmailOtp',
    type: 'otp',
    field: 'email',
    sourceStepId: 'parentEmail',
    section: 'petParent',
    onEnter: async (answers, conversation) => {
      const target = answers.parentEmail;
      const { devCode } = await otpService.issueChallenge({
        channel: conversation.channel,
        externalUserId: conversation.externalUserId,
        field: 'email',
        target,
      });
      const hint = devCode ? registerDonorText.devCodeHint(devCode) : '';
      return registerDonorText.emailCodeSent(maskEmail, target, hint);
    },
    prompt: () => registerDonorText.otpPrompt,
    next: nextOwnerStep('parentEmail'),
  },
  {
    id: 'locationChoice',
    type: 'choice',
    section: 'petParent',
    options: [
      { value: 'saved', label: registerDonorText.savedLocationLabel, keywords: ['saved', 'stored', 'current', 'same'] },
      { value: 'new', label: registerDonorText.newLocationLabel, keywords: ['new', 'different', 'other', 'moved'] },
    ],
    prompt: (answers) =>
      registerDonorText.locationChoicePrompt(answers),
    next: nextOwnerStep('locationChoice'),
  },
  {
    id: 'parentLocation',
    type: 'location',
    section: 'petParent',
    requireCoordinates: true,
    prompt: () => registerDonorText.parentLocationPrompt,
    next: () => null,
  },
];

module.exports = {
  id: 'registerDonor',
  openingMessage: registerDonorText.openingMessage,
  steps,
  firstStepId: 'species',
};
