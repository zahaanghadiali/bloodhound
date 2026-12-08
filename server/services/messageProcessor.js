const sharedText = require('../flowText/shared');
const medicalRecordsText = require('../flowText/medicalRecords');
const donorRequestsText = require('../flowText/donorRequests');
const registerDonorText = require('../flowText/registerDonor');
const mongoose = require('mongoose');
const Conversation = require('../models/Conversation');
const PetParent = require('../models/PetParent');
const Pet = require('../models/Pet');
const PetDocument = require('../models/PetDocument');
const DonorRequest = require('../models/DonorRequest');
const flowEngine = require('../engine/flowEngine');
const stepTypes = require('../engine/stepTypes');
const { detectGlobalCommand } = require('../engine/globalCommands');
const accountService = require('../services/accountService');
const identityService = require('../services/identityService');
const donorRequestService = require('../services/donorRequestService');
const otpService = require('../services/otpService');
const { storeDocument, storePetPhoto, resolveDocumentUrl, listPetDocuments } = require('../services/documentStorageService');
const { maskPhone } = require('../utils/mask');
const { records: recordsConfig, trustWebSessionPhone } = require('../config/env');

const OPENING_MESSAGE =
  sharedText.openingMessage;

const MENU_STEP = {
  id: 'menu',
  type: 'choice',
  options: [
    { value: 'findDonor', label: sharedText.findDonorLabel, shortLabel: sharedText.findDonorShortLabel, keywords: ['find', 'donor', 'search', 'need'] },
    { value: 'registerDonor', label: sharedText.registerDonorLabel, shortLabel: sharedText.registerDonorShortLabel, keywords: ['register', 'donate', 'sign up'] },
    { value: 'uploadRecords', label: sharedText.uploadRecordsLabel, shortLabel: sharedText.uploadRecordsShortLabel, keywords: ['upload', 'add file', 'add document'] },
    { value: 'viewRecords', label: sharedText.viewRecordsLabel, keywords: ['view', 'see', 'show', 'list', 'record', 'file', 'document', 'medical'] },
    { value: 'mySearches', label: sharedText.mySearchesLabel, keywords: ['my searches', 'my search', 'search status'] },
    { value: 'myRequests', label: sharedText.myRequestsLabel, keywords: ['my requests', 'view requests'] },
  ],
  prompt: () =>
    sharedText.menuPrompt,
};

const UPLOAD_CONFIRM_OPTIONS = [
  { value: true, label: medicalRecordsText.confirmUploadLabel },
  { value: false, label: medicalRecordsText.declineUploadLabel },
];

const ACCEPTED_UPLOAD_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/heic',
];

const HELP_MESSAGE =
  sharedText.helpMessage;

/**
 * Gets the conversation for a channel identity, creating it atomically with an
 * upsert so two simultaneous first messages cannot both insert one.
 * @param {string} channel Channel name.
 * @param {string} externalUserId Channel-specific user id.
 * @return {Promise<Object>} The Conversation document.
 */
async function loadOrCreateConversation(channel, externalUserId) {
  return Conversation.findOneAndUpdate(
    { channel, externalUserId },
    { $setOnInsert: { channel, externalUserId, answers: new Map(), history: [] } },
    { upsert: true, new: true, setDefaultsOnInsert: true, timestamps: false }
  );
}

/**
 * Builds one outbound reply message.
 * @param {string} text Message text.
 * @param {?Array<Object>=} options Quick-reply options to offer.
 * @param {Object=} extras Extra fields to merge in, such as listButton,
 *     optionsStyle or media.
 * @return {Object} The reply message.
 */
function reply(text, options, extras) {
  return { text, ...(options ? { options } : {}), ...extras };
}

// Use inbound activity, not updatedAt: background donor notifications also save conversations.
const INACTIVITY_TIMEOUT_MS = 60 * 60 * 1000;

function menuReply(conversation, error) {
  const whatsapp = conversation.channel === 'whatsapp';
  const prompt = whatsapp ? sharedText.menuQuestion : MENU_STEP.prompt();
  return reply(error ? `${error}\n\n${prompt}` : prompt, MENU_STEP.options,
    whatsapp ? { optionsStyle: 'list', hideOptionDescriptions: true } : undefined);
}

function openingReplies(conversation) {
  if (conversation.channel === 'whatsapp') {
    return [{ ...menuReply(conversation), text: sharedText.whatsappOpening(OPENING_MESSAGE) }];
  }
  return [reply(OPENING_MESSAGE), menuReply(conversation)];
}

function restartConversation(conversation) {
  flowEngine.reset(conversation);
  conversation.currentStepId = 'menu';
  conversation.pendingAction = null;
  conversation.pendingPetIds = [];
  conversation.pendingPhone = null;
  conversation.pendingPurpose = null;
  conversation.pendingDonorRequests = [];
  conversation.pendingDonorAcceptRequestId = null;
  conversation.pendingUnlimitedConfirmRequestId = null;
  conversation.pendingListType = null;
  conversation.pendingListOffset = 0;
  return openingReplies(conversation);
}

/**
 * Converts a flow engine result into a reply.
 * @param {{prompt: string, options: ?Array<Object>, listButton:
 *     (string|undefined)}} result Result of flowEngine.start, advance or back.
 * @param {string=} error Validation error to show above the prompt.
 * @return {Object} The reply message.
 */
function flowReply(result, error) {
  const text = error ? `${error}\n\n${result.prompt}` : result.prompt;
  return reply(text, result.options, result.listButton ? { listButton: result.listButton } : undefined);
}

/**
 * Runs a command that works at any point in any flow, such as BACK, CANCEL,
 * PAUSE or MY_SEARCHES, mutating the conversation as needed.
 * @param {string} command Key from globalCommands.COMMANDS.
 * @param {Object} conversation Conversation document.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function handleGlobalCommand(command, conversation) {
  const { channel, externalUserId } = conversation;

  switch (command) {
    case 'HELP':
      return [reply(HELP_MESSAGE)];

    case 'BACK': {
      const result = await flowEngine.back(conversation);
      return [result.ok ? flowReply(result) : reply(result.message)];
    }

    case 'RESTART':
    case 'CANCEL':
      return restartConversation(conversation);

    case 'PAUSE': {
      const parent = await accountService.findParent(channel, externalUserId);
      if (!parent) {
        return [reply(sharedText.donorProfileNotFound)];
      }
      const pets = await Pet.find({ owner: parent._id, donorStatus: { $ne: 'deleted' } }).sort({ createdAt: 1 });
      if (pets.length === 0) {
        return [reply(sharedText.donorProfileNotFound)];
      }
      if (pets.length === 1) {
        await Pet.updateOne({ _id: pets[0]._id }, { donorStatus: 'paused' });
        return [
          reply(
            sharedText.profilePaused(pets)
          ),
        ];
      }
      conversation.pendingAction = 'pauseSelect';
      conversation.pendingPetIds = pets.map((p) => p._id);
      const petList = pets
        .map((p, i) => sharedText.pausePetRow(i, p))
        .join('\n');
      return [
        reply(
          sharedText.pauseSelectionPrompt(petList)
        ),
      ];
    }

    case 'RESUME': {
      const result = await accountService.resumeAccount(channel, externalUserId);
      return [
        reply(
          result.ok
            ? sharedText.profileResumed
            : sharedText.donorProfileNotFound
        ),
      ];
    }

    case 'DELETE': {
      const result = await accountService.deleteAccount(channel, externalUserId);
      return [
        reply(
          result.ok
            ? sharedText.profileDeleted
            : sharedText.donorProfileNotFound
        ),
      ];
    }

    case 'STOP_SEARCH': {
      const parent = await accountService.findParent(channel, externalUserId);
      const request = parent && (await donorRequestService.findActiveForSearcher(parent._id));
      if (!request) {
        return [reply(sharedText.noActiveSearch)];
      }
      await donorRequestService.stopRequest(request);
      conversation.pendingUnlimitedConfirmRequestId = null;
      return [reply(sharedText.searchStopped)];
    }

    case 'MY_REQUESTS':
      return showRequestsPage(conversation, 0);

    case 'MY_SEARCHES':
      return showSearchesPage(conversation, 0);

    default:
      return [reply(sharedText.unrecognisedInput)];
  }
}

/**
 * Fills in the phone number and its verification on WhatsApp, where the
 * sender's number is proven by the channel and the flows skip their phone and
 * OTP steps.
 * @param {Object} conversation Conversation document.
 * @param {Object} answers Answers from a completed flow.
 * @return {Object} The answers, with parentPhone and parentPhoneOtp added when
 *     on WhatsApp and no phone was collected.
 */
function withChannelVerifiedPhone(conversation, answers) {
  if (conversation.channel !== 'whatsapp' || answers.parentPhone) return answers;
  const digits = String(conversation.externalUserId || '').replace(/\D/g, '');
  return { ...answers, parentPhone: `+${digits}`, parentPhoneOtp: new Date() };
}

/**
 * Saves a completed registerDonor flow: updates the pet parent resolved by
 * phone number, stores the pet's photo and creates the pet.
 * @param {Object} conversation Conversation document; its petParent is set.
 * @param {Object} answers Answers from the completed flow.
 * @return {Promise<{parent: Object, pet: Object}>} The saved pet parent and
 *     pet.
 * @throws {Error} If the photo cannot be stored or a document fails validation.
 */
async function persistRegisteredDonor(conversation, answers) {
  const { channel, externalUserId } = conversation;
  const locationAnswer = answers.parentLocation;
  const isGeoPoint = locationAnswer?.type === 'Point';

  const parentUpdate = {
    name: answers.parentName,
    phone: answers.parentPhone,
    email: answers.parentEmail,
    consentAcceptedAt: conversation.consentAcceptedAt,
    location: isGeoPoint ? { type: 'Point', coordinates: locationAnswer.coordinates } : undefined,
    address: isGeoPoint ? locationAnswer.address || undefined : undefined,
    locationText: isGeoPoint ? locationAnswer.text || null : locationAnswer.text,
    phoneVerifiedAt: answers.parentPhoneOtp || null,
    emailVerifiedAt: answers.parentEmailOtp || null,
    deletedAt: null,
  };

  const { parent: resolved } = await identityService.resolveParentByPhone({ channel, externalUserId, phone: answers.parentPhone });
  const parent = await PetParent.findByIdAndUpdate(resolved._id, { $set: parentUpdate }, { new: true });

  const petId = new mongoose.Types.ObjectId();
  const photo = answers.photo ? await storePetPhoto(petId, answers.photo) : null;

  const pet = await Pet.create({
    _id: petId,
    owner: parent._id,
    species: answers.species,
    sex: answers.sex,
    name: answers.name,
    photoKey: photo?.key || undefined,
    photoUrl: photo?.url || null,
    dob: answers.dob,
    weightKg: answers.weight,
    breed: answers.breed,
    bloodType: { known: !!answers.bloodTypeKnown, value: answers.bloodTypeValue || null },
    vaccinated: !!answers.vaccinated,
    healthConditions: { has: !!answers.healthConditions, notes: answers.healthConditions ? answers.healthConditionsNotes || null : null },
    location: parent.location,
    address: parent.address,
    locationText: parent.locationText,
    donorStatus: 'active',
  });

  conversation.petParent = parent._id;
  return { parent, pet };
}

/**
 * Handles a reply to the "which pets should we pause?" prompt set by the PAUSE
 * command.
 * @param {Object} conversation Conversation document.
 * @param {?string} text Reply text: list numbers such as "1,3", "all" or
 *     "cancel".
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function resolvePauseSelection(conversation, text) {
  const raw = (text || '').trim().toLowerCase();
  const petIds = conversation.pendingPetIds || [];

  if (raw === 'cancel' || raw === 'stop' || raw === 'exit') {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(sharedText.cancelled)];
  }

  const pets = await Pet.find({ _id: { $in: petIds } });
  let selected;
  if (raw === 'all') {
    selected = pets;
  } else {
    const indices = raw.split(',').map((s) => parseInt(s.trim(), 10));
    selected = indices
      .filter((i) => Number.isInteger(i) && i >= 1 && i <= petIds.length)
      .map((i) => pets.find((p) => String(p._id) === String(petIds[i - 1])))
      .filter(Boolean);
  }

  if (selected.length === 0) {
    return [reply(sharedText.invalidPauseSelection)];
  }

  await Pet.updateMany({ _id: { $in: selected.map((p) => p._id) } }, { donorStatus: 'paused' });
  conversation.pendingAction = null;
  conversation.pendingPetIds = [];
  const names = selected.map((p) => p.name || sharedText.unnamedPet).join(', ');
  return [reply(sharedText.profilesPaused(names))];
}

/**
 * Finds every active pet parent that shares a phone number. One owner can have
 * several records, one per device or session they registered from.
 * @param {string} phone Canonical phone number.
 * @return {Promise<Array<Object>>} Matching PetParent documents.
 */
async function findParentsByPhone(phone) {
  return PetParent.find({ phone, deletedAt: null });
}

/**
 * Finds pet parents whose phone matches a WhatsApp sender number, with or
 * without a leading "+".
 * @param {string} externalUserId WhatsApp `from` number.
 * @return {Promise<Array<Object>>} Matching PetParent documents; empty if the
 *     id has no digits.
 */
async function findParentsByWhatsAppNumber(externalUserId) {
  const digits = String(externalUserId || '').replace(/\D/g, '');
  if (!digits) return [];
  return PetParent.find({ deletedAt: null, phone: { $in: [digits, `+${digits}`] } });
}

/**
 * Checks whether this device or session OTP-verified a phone number for the
 * records flows within RECORDS_VERIFICATION_TTL_DAYS.
 * @param {Object} conversation Conversation document.
 * @return {boolean} True if the verification is still fresh.
 */
function hasFreshRecordsVerification(conversation) {
  if (!conversation.verifiedPhone || !conversation.phoneVerifiedForRecordsAt) return false;
  const ttlMs = recordsConfig.phoneVerificationTtlDays * 24 * 60 * 60 * 1000;
  return Date.now() - conversation.phoneVerifiedForRecordsAt.getTime() < ttlMs;
}

/**
 * Starts the upload or view medical records flow from the main menu. The owner
 * is identified by registered phone number: WhatsApp proves it on every
 * message, while other channels need an OTP once per session until the
 * verification expires.
 * @param {Object} conversation Conversation document.
 * @param {string} purpose 'upload' or 'view'.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function startRecordsFlow(conversation, purpose) {
  conversation.currentStepId = null;

  if (conversation.channel === 'whatsapp') {
    const parents = await findParentsByWhatsAppNumber(conversation.externalUserId);
    if (parents.length === 0) {
      return [reply(medicalRecordsText.whatsappProfileNotFound)];
    }
    return startPetSelection(conversation, parents, purpose);
  }

  if (hasFreshRecordsVerification(conversation)) {
    const parents = await findParentsByPhone(conversation.verifiedPhone);
    if (parents.length > 0) {
      return startPetSelection(conversation, parents, purpose);
    }
  }

  conversation.pendingAction = 'recordsPhone';
  conversation.pendingPurpose = purpose;
  conversation.pendingPetIds = [];
  return [reply(medicalRecordsText.phonePrompt)];
}

/**
 * Handles the phone number entered for the records flows: looks up the owner
 * and, if found, sends an OTP to confirm it is really them.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 * @throws {Error} If the OTP provider fails to deliver the code.
 */
async function resolveRecordsPhone(conversation, input) {
  const result = stepTypes.validators.phone(input);
  if (!result.valid) {
    return [reply(medicalRecordsText.phoneErrorPrompt(result))];
  }

  const parents = await findParentsByPhone(result.value);
  if (parents.length === 0) {
    conversation.pendingAction = null;
    conversation.pendingPurpose = null;
    return [reply(medicalRecordsText.phoneProfileNotFound)];
  }

  conversation.pendingPhone = result.value;
  conversation.pendingAction = 'recordsOtp';
  const { channel, externalUserId } = conversation;
  const { devCode } = await otpService.issueChallenge({ channel, externalUserId, field: 'phone', target: result.value });
  const hint = devCode ? medicalRecordsText.devCodeHint(devCode) : '';
  return [
    reply(
      medicalRecordsText.phoneCodeSent(maskPhone, result, hint)
    ),
  ];
}

/**
 * Handles the OTP entered for the records flows. On success it remembers the
 * verified phone on the conversation and moves on to picking a pet.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 * @throws {Error} If the OTP provider fails to deliver a resent code.
 */
async function resolveRecordsOtp(conversation, input) {
  const { channel, externalUserId } = conversation;
  const raw = (input.text || '').trim().toLowerCase();

  if (raw === 'resend' || raw === 'resend code') {
    const result = await otpService.resend({ channel, externalUserId, field: 'phone', target: conversation.pendingPhone });
    if (!result.ok) return [reply(result.error)];
    const hint = result.devCode ? medicalRecordsText.resentDevCodeHint(result) : '';
    return [reply(medicalRecordsText.codeResent(maskPhone, conversation, hint))];
  }

  const code = (input.text || '').trim().replace(/\s/g, '');
  if (!/^\d{4,8}$/.test(code)) {
    return [reply(medicalRecordsText.invalidCode)];
  }

  const result = await otpService.verifyCode({ channel, externalUserId, field: 'phone', code });
  if (!result.ok) {
    return [reply(medicalRecordsText.otpErrorPrompt(result))];
  }

  const parents = await findParentsByPhone(conversation.pendingPhone);
  const purpose = conversation.pendingPurpose;
  const verifiedPhone = conversation.pendingPhone;
  conversation.pendingPhone = null;

  if (parents.length === 0) {
    conversation.pendingAction = null;
    conversation.pendingPurpose = null;
    return [reply(medicalRecordsText.profileRemoved)];
  }

  conversation.verifiedPhone = verifiedPhone;
  conversation.phoneVerifiedForRecordsAt = new Date();

  return startPetSelection(conversation, parents, purpose);
}

/**
 * Continues a records flow once the owner is verified, branching on how many
 * pets they have across every pet parent sharing their phone.
 * @param {Object} conversation Conversation document.
 * @param {Array<Object>} parents PetParent documents for the verified owner.
 * @param {string} purpose 'upload' or 'view'.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function startPetSelection(conversation, parents, purpose) {
  const pets = await Pet.find({ owner: { $in: parents.map((p) => p._id) }, donorStatus: { $ne: 'deleted' } }).sort({ createdAt: 1 });
  if (pets.length === 0) {
    conversation.pendingAction = null;
    conversation.pendingPurpose = null;
    return [reply(medicalRecordsText.noPets)];
  }

  if (pets.length === 1) {
    return purpose === 'upload' ? beginUpload(conversation, pets[0]) : finishView(conversation, pets[0]);
  }

  conversation.pendingAction = purpose === 'upload' ? 'uploadRecordsSelect' : 'viewRecordsSelect';
  conversation.pendingPetIds = pets.map((p) => p._id);
  conversation.pendingPurpose = null;
  return [petSelectionPrompt(pets, purpose)];
}

const PET_OPTION_PREFIX = 'pet:';
const VIEW_DOC_PREFIX = 'viewDoc:';
const VIEW_DOCS_PAGE_PREFIX = 'viewDocs:';

const MAX_LIST_ROWS = 10;

/**
 * Builds the "which pet?" prompt with one tappable option per pet. Beyond what
 * one list can hold, the pets are also numbered so each stays reachable by
 * typing.
 * @param {Array<Object>} pets Pet documents to choose from.
 * @param {string} purpose 'upload' or 'view'.
 * @param {string=} prefix Text to show above the question.
 * @return {Object} The reply message.
 */
function petSelectionPrompt(pets, purpose, prefix) {
  const verb = purpose === 'upload' ? medicalRecordsText.petUploadVerb : medicalRecordsText.petViewVerb;
  const options = pets.map((p) => ({
    value: `${PET_OPTION_PREFIX}${p._id}`,
    label: medicalRecordsText.petLabel(p),
  }));
  const numbered = pets.length > MAX_LIST_ROWS
    ? medicalRecordsText.numberedPetList(pets)
    : '';
  const text = medicalRecordsText.petSelectionPrompt(prefix, verb, numbered);
  return reply(text, options, { listButton: medicalRecordsText.petListButton });
}

/**
 * Resolves a reply to a pet prompt, either a tapped option or a typed list
 * number, to one of the conversation's pendingPetIds.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {?Object} The matching pet id, or null.
 */
function matchPendingPetId(conversation, input) {
  const petIds = conversation.pendingPetIds || [];
  if (typeof input.payload === 'string' && input.payload.startsWith(PET_OPTION_PREFIX)) {
    const id = input.payload.slice(PET_OPTION_PREFIX.length);
    return petIds.find((p) => String(p) === id) || null;
  }
  const index = parseInt((input.text || '').trim(), 10);
  return Number.isInteger(index) && index >= 1 && index <= petIds.length ? petIds[index - 1] : null;
}

/**
 * Re-sends the pet prompt after a reply that matched no pet.
 * @param {Object} conversation Conversation document.
 * @param {string} purpose 'upload' or 'view'.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function repromptPetSelection(conversation, purpose) {
  const pets = await Pet.find({ _id: { $in: conversation.pendingPetIds || [] } }).sort({ createdAt: 1 });
  return [petSelectionPrompt(pets, purpose, medicalRecordsText.invalidPetSelection)];
}

/**
 * Asks for confirmation before adding files to a pet's medical records.
 * @param {Object} conversation Conversation document.
 * @param {Object} pet Pet document the files are for.
 * @return {Array<Object>} Reply messages to send, in order.
 */
function beginUpload(conversation, pet) {
  conversation.pendingAction = 'uploadRecordsConfirm';
  conversation.pendingPetIds = [pet._id];
  conversation.pendingPurpose = null;
  return [
    reply(medicalRecordsText.uploadConfirmation(pet), UPLOAD_CONFIRM_OPTIONS),
  ];
}

/**
 * Ends the view flow by listing a pet's medical records.
 * @param {Object} conversation Conversation document.
 * @param {Object} pet Pet document to show.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function finishView(conversation, pet) {
  conversation.pendingAction = null;
  conversation.pendingPurpose = null;
  return [await documentsListReply(pet, 0)];
}

/**
 * Handles a reply to the "which pet are these files for?" prompt.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function resolveUploadPetSelection(conversation, input) {
  const raw = (input.text || '').trim().toLowerCase();

  if (raw === 'cancel' || raw === 'stop' || raw === 'exit') {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(medicalRecordsText.cancelled)];
  }

  const petId = matchPendingPetId(conversation, input);
  if (!petId) {
    return repromptPetSelection(conversation, 'upload');
  }

  const pet = await Pet.findById(petId);
  if (!pet) {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(medicalRecordsText.petNotFound)];
  }
  return beginUpload(conversation, pet);
}

/**
 * Handles the yes/no reply to the upload confirmation.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function resolveUploadConfirm(conversation, input) {
  const result = stepTypes.validators.confirm(input, {});
  if (!result.valid) {
    return [reply(medicalRecordsText.retryUploadConfirmation, UPLOAD_CONFIRM_OPTIONS)];
  }
  if (!result.value) {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(medicalRecordsText.uploadDeclined)];
  }
  conversation.pendingAction = 'uploadRecordsFile';
  return [reply(medicalRecordsText.uploadPrompt)];
}

/**
 * Handles each message while files are being uploaded: stores an accepted
 * attachment as a pending pet document, or ends on "done" or "cancel".
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 * @throws {Error} If the file cannot be stored.
 */
async function resolveUploadFile(conversation, input) {
  const raw = (input.text || '').trim().toLowerCase();

  if (raw === 'done' || raw === 'finish' || raw === 'stop') {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(medicalRecordsText.uploadComplete)];
  }
  if (raw === 'cancel') {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(medicalRecordsText.cancelled)];
  }

  const attachment = input.attachment;
  if (!attachment || !attachment.dataUrl || !ACCEPTED_UPLOAD_TYPES.includes(attachment.mimeType)) {
    return [reply(medicalRecordsText.attachmentRequired)];
  }

  const petId = (conversation.pendingPetIds || [])[0];
  if (!petId) {
    conversation.pendingAction = null;
    return [reply(medicalRecordsText.uploadFailed)];
  }

  const pet = await Pet.findById(petId).select('owner');
  if (!pet) {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(medicalRecordsText.petNotFound)];
  }

  const filename = attachment.filename || medicalRecordsText.defaultFilename;
  const stored = await storeDocument({ petId, category: 'documents', filename, mimeType: attachment.mimeType, dataUrl: attachment.dataUrl });

  await PetDocument.create({
    pet: pet._id,
    owner: pet.owner,
    filename,
    mimeType: attachment.mimeType,
    storageKey: stored.key || undefined,
    url: stored.url || undefined,
    sizeBytes: attachment.sizeBytes,
    status: 'pending',
  });
  return [reply(medicalRecordsText.fileAdded(filename))];
}

/**
 * Builds a tappable list of a pet's medical records. A list holds 10 rows, so a
 * longer set gives its last row to a "More files" entry for the next page.
 * @param {Object} pet Pet document.
 * @param {number} offset Index of the first record to show.
 * @return {Promise<Object>} The reply message.
 */
async function documentsListReply(pet, offset) {
  const docs = await listPetDocuments(pet._id);
  const name = pet.name || medicalRecordsText.unnamedPet;
  if (docs.length === 0) {
    return reply(medicalRecordsText.noDocuments(name));
  }

  const start = offset >= 0 && offset < docs.length ? offset : 0;
  const fitsOnePage = docs.length - start <= MAX_LIST_ROWS;
  const page = docs.slice(start, start + (fitsOnePage ? MAX_LIST_ROWS : MAX_LIST_ROWS - 1));
  const options = page.map((d) => {
    const statusLabel = d.status === 'verified' ? medicalRecordsText.verifiedLabel : medicalRecordsText.pendingReviewLabel;
    const date = d.uploadedAt ? new Date(d.uploadedAt).toLocaleDateString() : null;
    return {
      value: `${VIEW_DOC_PREFIX}${pet._id}:${d._id}`,
      label: d.filename,
      description: `${statusLabel}${date ? ` · ${date}` : ''}`,
    };
  });

  const next = start + page.length;
  if (next < docs.length) {
    options.push({
      value: `${VIEW_DOCS_PAGE_PREFIX}${pet._id}:${next}`,
      label: medicalRecordsText.moreFilesLabel,
      description: medicalRecordsText.moreFilesDescription(docs, next),
    });
  }

  const range = page.length < docs.length ? medicalRecordsText.pageRange(start, next) : '';
  return reply(medicalRecordsText.documentsPrompt(name, docs, range), options, {
    optionsStyle: 'list',
    listButton: medicalRecordsText.filesListButton,
  });
}

/**
 * Looks up a pet named in a client-supplied payload, but only if it belongs to
 * whoever this conversation has proven itself to be: the WhatsApp sender's
 * number, or a still-fresh OTP-verified phone elsewhere.
 * @param {Object} conversation Conversation document.
 * @param {string} petId Pet id taken from the payload.
 * @return {Promise<?Object>} The pet, or null if the id is invalid or the pet
 *     is not the caller's.
 */
async function findOwnedPet(conversation, petId) {
  if (!mongoose.isValidObjectId(petId)) return null;

  let parents = [];
  if (conversation.channel === 'whatsapp') {
    parents = await findParentsByWhatsAppNumber(conversation.externalUserId);
  } else if (hasFreshRecordsVerification(conversation)) {
    parents = await findParentsByPhone(conversation.verifiedPhone);
  }
  if (parents.length === 0) return null;

  return Pet.findOne({ _id: petId, owner: { $in: parents.map((p) => p._id) }, donorStatus: { $ne: 'deleted' } });
}

const RECORDS_EXPIRED_MESSAGE = medicalRecordsText.expiredList;

/**
 * Shows another page of a pet's files, from the list's "More files" row.
 * @param {Object} conversation Conversation document.
 * @param {string} payload Payload of the form "viewDocs:{petId}:{offset}".
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function showDocumentsPage(conversation, payload) {
  const [petId, offset] = payload.slice(VIEW_DOCS_PAGE_PREFIX.length).split(':');
  const pet = await findOwnedPet(conversation, petId);
  if (!pet) return [reply(RECORDS_EXPIRED_MESSAGE)];
  return [await documentsListReply(pet, parseInt(offset, 10) || 0)];
}

/**
 * Opens one file tapped in the records list by replying with the file itself as
 * media. Stored files get a freshly signed URL each time.
 * @param {Object} conversation Conversation document.
 * @param {string} payload Payload of the form "viewDoc:{petId}:{docId}".
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 * @throws {Error} If the storage provider fails to sign the URL.
 */
async function openDocument(conversation, payload) {
  const [petId, docId] = payload.slice(VIEW_DOC_PREFIX.length).split(':');
  const pet = await findOwnedPet(conversation, petId);
  const doc = pet && mongoose.isValidObjectId(docId) && (await PetDocument.findOne({ _id: docId, pet: pet._id }));
  if (!doc) return [reply(RECORDS_EXPIRED_MESSAGE)];

  const url = await resolveDocumentUrl(doc);
  const isLink = /^https?:\/\//.test(url || '');
  if (!url || (!isLink && conversation.channel !== 'mock')) {
    return [reply(medicalRecordsText.documentUnavailable(doc))];
  }

  return [reply(medicalRecordsText.documentCaption(doc), undefined, { media: { url, filename: doc.filename, mimeType: doc.mimeType } })];
}

/**
 * Handles a reply to the "which pet would you like to see?" prompt.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function resolveViewPetSelection(conversation, input) {
  const raw = (input.text || '').trim().toLowerCase();

  if (raw === 'cancel' || raw === 'stop' || raw === 'exit') {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(medicalRecordsText.cancelled)];
  }

  const petId = matchPendingPetId(conversation, input);
  if (!petId) {
    return repromptPetSelection(conversation, 'view');
  }

  const pet = await Pet.findById(petId);
  if (!pet) {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    return [reply(medicalRecordsText.petNotFound)];
  }
  return finishView(conversation, pet);
}

/**
 * Rebuilds the answer a location step produces from a stored pet or owner, so a
 * saved location can stand in for a newly shared one.
 * @param {?Object} doc Pet or PetParent document.
 * @return {?{type: string, coordinates: Array<number>, address: ?Object, text:
 *     ?string}} The location answer, or null when the document has no
 *     coordinates.
 */
function savedLocationAnswer(doc) {
  if (doc?.location?.coordinates?.length !== 2) return null;
  return {
    type: 'Point',
    coordinates: doc.location.coordinates,
    address: doc.address ? doc.address.toObject() : null,
    text: doc.locationText || null,
  };
}

/**
 * Collects everything a flow can skip asking because the person's profile
 * already has it: name, verified phone and email, the saved location
 * (registerDonor), and registered pets (findDonor).
 * @param {Object} conversation Conversation document.
 * @param {string} flowId 'registerDonor' or 'findDonor'.
 * @return {Promise<{seed: Object, firstStepId: (string|undefined)}>} Options
 *     for flowEngine.start.
 */
async function flowStartOptions(conversation, flowId) {
  const { channel, externalUserId } = conversation;
  const seed = {};

  let parents;
  if (channel === 'whatsapp') {
    parents = await findParentsByWhatsAppNumber(externalUserId);
    seed.parentPhone = `+${String(externalUserId).replace(/\D/g, '')}`;
    seed.parentPhoneOtp = new Date();
  } else {
    const parent = await accountService.findParent(channel, externalUserId);
    parents = parent ? [parent] : [];
    if (trustWebSessionPhone && parent?.phone && parent.phoneVerifiedAt) {
      seed.parentPhone = parent.phone;
      seed.parentPhoneOtp = parent.phoneVerifiedAt;
    }
  }
  if (parents.length === 0) return { seed };

  const ordered = [...parents].sort((a, b) => (b.channel === channel) - (a.channel === channel));
  /**
   * Finds the first pet parent, this channel's own first, that passes a test.
   * @param {function(Object): *} test Predicate applied to each pet parent.
   * @return {Object|undefined} The first matching pet parent, if any.
   */
  const firstWith = (test) => ordered.find(test);

  const named = firstWith((p) => p.name);
  if (named) seed.parentName = named.name;

  if (flowId === 'registerDonor') {
    const withEmail = firstWith((p) => p.email && p.emailVerifiedAt);
    if (withEmail) {
      seed.parentEmail = withEmail.email;
      seed.parentEmailOtp = withEmail.emailVerifiedAt;
    }
    const savedLocation = savedLocationAnswer(firstWith((p) => savedLocationAnswer(p)));
    if (savedLocation) seed.savedLocation = savedLocation;
    return { seed };
  }

  const pets = await Pet.find({ owner: { $in: parents.map((p) => p._id) }, donorStatus: { $ne: 'deleted' } }).sort({ createdAt: 1 });
  if (pets.length === 0) return { seed };

  seed.myPets = pets.map((p) => ({
    id: String(p._id),
    name: p.name || sharedText.unnamedPet,
    species: p.species,
    location: savedLocationAnswer(p),
  }));

  if (pets.length > 1) return { seed, firstStepId: 'pet' };
  seed.pet = seed.myPets[0].id;
  return { seed, firstStepId: seed.myPets[0].location ? 'locationChoice' : 'location' };
}

/**
 * Folds registerDonor's "use my saved location" choice back into the plain
 * parentLocation answer its completion expects.
 * @param {Object} answers Answers from the completed flow.
 * @return {Object} The answers, with parentLocation set from the saved location
 *     when that was chosen.
 */
function resolveRegisterDonorAnswers(answers) {
  if (answers.locationChoice !== 'saved' || !answers.savedLocation) return answers;
  return { ...answers, parentLocation: answers.savedLocation };
}

/**
 * Folds a registered-pet pick and "use saved location" back into the plain
 * species and location answers findDonor's completion expects.
 * @param {Object} answers Answers from the completed flow.
 * @return {Object} The answers, with species and location filled from the
 *     chosen pet when one was picked.
 */
function resolveFindDonorAnswers(answers) {
  const pet = (answers.myPets || []).find((p) => p.id === answers.pet);
  if (!pet) return answers;
  return {
    ...answers,
    species: pet.species,
    location: answers.locationChoice === 'saved' && pet.location ? pet.location : answers.location,
  };
}

/**
 * Saves the searcher's own pet parent record from the findDonor flow's name,
 * phone and OTP answers.
 * @param {Object} conversation Conversation document.
 * @param {Object} answers Answers from the completed flow.
 * @return {Promise<Object>} The updated PetParent document.
 */
async function persistSearcherProfile(conversation, answers) {
  const { channel, externalUserId } = conversation;
  const { parent: resolved } = await identityService.resolveParentByPhone({ channel, externalUserId, phone: answers.parentPhone });
  const parent = await PetParent.findByIdAndUpdate(
    resolved._id,
    {
      $set: {
        name: answers.parentName,
        phone: answers.parentPhone,
        phoneVerifiedAt: answers.parentPhoneOtp || null,
        deletedAt: null,
      },
    },
    { new: true }
  );
  return parent;
}

/**
 * Starts a donor search once findDonor completes, unless the searcher already
 * has one running.
 * @param {Object} conversation Conversation document.
 * @param {Object} answers Answers from the completed flow.
 * @return {Promise<string>} Status text to show the searcher.
 * @throws {Error} If the request cannot be saved or a notification fails.
 */
async function startDonorRequest(conversation, answers) {
  const parent = await persistSearcherProfile(conversation, answers);

  const existing = await donorRequestService.findActiveForSearcher(parent._id);
  if (existing) {
    return donorRequestsText.existingSearch;
  }

  const locationAnswer = answers.location;
  if (locationAnswer.type === 'Point') {
    return donorRequestService.createRequest({
      searcherParentId: parent._id,
      species: answers.species,
      point: { coordinates: locationAnswer.coordinates },
      locationText: locationAnswer.text || null,
      maxRadiusKm: answers.maxRadius,
    });
  }

  return donorRequestService.createTextSearchRequest({
    searcherParentId: parent._id,
    species: answers.species,
    locationText: locationAnswer.text,
  });
}

/**
 * Appends the prompt for the next queued donor ask, if any remain, once the
 * current one is fully resolved.
 * @param {Object} conversation Conversation document.
 * @param {Array<Object>} replies Reply messages built so far; mutated.
 * @return {Array<Object>} The same replies array.
 */
function withNextPendingAsk(conversation, replies) {
  if (conversation.pendingDonorRequests.length > 0 && conversation.pendingAction !== 'donorAcceptPetSelect') {
    replies.push(reply(donorRequestsText.pendingRequestPrompt, donorRequestService.DONOR_RESPONSE_OPTIONS));
  }
  return replies;
}

/**
 * Builds the "which pet will be donating?" prompt with one tappable option per
 * eligible pet.
 * @param {Array<Object>} pets Eligible Pet documents.
 * @param {string=} prefix Text to show above the question.
 * @return {Object} The reply message.
 */
function donorPetPrompt(pets, prefix) {
  const options = pets.map((p) => ({
    value: `${PET_OPTION_PREFIX}${p._id}`,
    label: donorRequestsText.petLabel(p),
  }));
  return reply(donorRequestsText.petSelectionPrompt(prefix), options, { listButton: donorRequestsText.petListButton });
}

/**
 * Records a donor's accept or decline of a request. A decline finishes
 * immediately; an accept picks the only eligible pet or asks which pet is
 * donating.
 * @param {Object} conversation Conversation document.
 * @param {Object} parent PetParent document of the responding donor.
 * @param {string|Object} requestId Id of the DonorRequest.
 * @param {boolean} accepted Whether the donor agreed to help.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 * @throws {Error} If the searcher cannot be notified.
 */
async function respondToDonorRequestId(conversation, parent, requestId, accepted) {
  const request = await DonorRequest.findById(requestId);
  if (!request || request.phase === 'stopped' || request.phase === 'expired') {
    return [reply(donorRequestsText.inactiveRequest)];
  }

  await donorRequestService.clearPendingAsk(parent._id, requestId);
  conversation.pendingDonorRequests = conversation.pendingDonorRequests.filter(
    (p) => String(p.requestId) !== String(requestId)
  );

  if (!accepted) {
    await donorRequestService.recordDonorResponse(request, parent._id, { accepted: false });
    return [reply(donorRequestsText.declinedResponse)];
  }

  const eligiblePets = await donorRequestService.getEligiblePets(parent._id, request.species);
  if (eligiblePets.length === 0) {
    return [reply(donorRequestsText.noEligiblePets)];
  }
  if (eligiblePets.length === 1) {
    await donorRequestService.recordDonorResponse(request, parent._id, { accepted: true, petId: eligiblePets[0]._id });
    return [reply(donorRequestsText.singlePetAccepted(eligiblePets))];
  }

  conversation.pendingAction = 'donorAcceptPetSelect';
  conversation.pendingPetIds = eligiblePets.map((p) => p._id);
  conversation.pendingDonorAcceptRequestId = request._id;
  return [donorPetPrompt(eligiblePets)];
}

/**
 * Handles a donor's yes/no reply to the ask at the head of their pending
 * donor-request queue.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 * @throws {Error} If the searcher cannot be notified.
 */
async function resolveDonorRequestResponse(conversation, input) {
  const result = stepTypes.validators.confirm(input, { optionsOverride: donorRequestService.DONOR_RESPONSE_OPTIONS });
  if (!result.valid) {
    return [reply(donorRequestsText.responsePrompt, donorRequestService.DONOR_RESPONSE_OPTIONS)];
  }

  const [head, ...rest] = conversation.pendingDonorRequests;
  conversation.pendingDonorRequests = rest;

  const parent = await accountService.findParent(conversation.channel, conversation.externalUserId);
  if (!parent) {
    return withNextPendingAsk(conversation, [reply(donorRequestsText.inactiveRequest)]);
  }

  const replies = await respondToDonorRequestId(conversation, parent, head.requestId, result.value);
  return withNextPendingAsk(conversation, replies);
}

/**
 * Stops one of the searcher's own searches from the "my searches" list.
 * @param {Object} conversation Conversation document.
 * @param {Object} parent PetParent document of the searcher.
 * @param {string} requestId Id of the DonorRequest to stop.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function stopSearchById(conversation, parent, requestId) {
  const request = await DonorRequest.findById(requestId);
  if (!request || String(request.searcher) !== String(parent._id)) {
    return [reply(donorRequestsText.searchNotFound)];
  }
  if (request.phase === 'stopped' || request.phase === 'expired') {
    return [reply(donorRequestsText.searchAlreadyClosed)];
  }
  await donorRequestService.stopRequest(request);
  if (String(conversation.pendingUnlimitedConfirmRequestId) === String(requestId)) {
    conversation.pendingUnlimitedConfirmRequestId = null;
  }
  return [reply(donorRequestsText.searchStopped)];
}

const LIST_PAGE_SIZE = 2;

const SEARCH_PHASE_LABEL = {
  active: donorRequestsText.searchingLabel,
  awaiting_unlimited_confirmation: donorRequestsText.awaitingConfirmationLabel,
  unlimited: donorRequestsText.unlimitedSearchLabel,
  stopped: donorRequestsText.stoppedLabel,
  expired: donorRequestsText.expiredLabel,
};

/**
 * Formats one of the searcher's own searches as a reply, with a stop button
 * while it is still open.
 * @param {Object} r Request summary from listSentForSearcher.
 * @return {Object} The reply message.
 */
function formatSearchItem(r) {
  const area = r.searchMode === 'text' ? donorRequestsText.textSearchArea(r) : donorRequestsText.radiusSearchArea(r);
  const radiusPart = r.searchMode === 'text' ? '' : donorRequestsText.radiusSummary(r);
  const header = `${r.species === 'dog' ? donorRequestsText.dogEmoji : donorRequestsText.catEmoji} ${area}${radiusPart}`;
  const acceptedLines = r.accepted
    .map((a) => donorRequestsText.acceptedDonorRow(a))
    .join('\n');
  const text = [header, SEARCH_PHASE_LABEL[r.phase] || r.phase, acceptedLines].filter(Boolean).join('\n');
  const isOpen = r.phase !== 'stopped' && r.phase !== 'expired';
  return reply(text, isOpen ? [{ value: `stopSearch:${r._id}`, label: donorRequestsText.stopSearchLabel }] : undefined);
}

const REQUEST_STATUS_LABEL = {
  pending: donorRequestsText.pendingLabel,
  accepted: donorRequestsText.acceptedLabel,
  declined: donorRequestsText.declinedLabel,
  expired: donorRequestsText.expiredLabel,
};

/**
 * Formats one request the donor was asked about as a reply, with accept and
 * decline buttons while it is pending.
 * @param {Object} r Request summary from listReceivedForOwner.
 * @return {Object} The reply message.
 */
function formatRequestItem(r) {
  const header = donorRequestsText.requestHeader(r);
  const petPart = r.myPet ? ` — ${r.myPet.name || donorRequestsText.unnamedPet}` : '';
  const contactLine = donorRequestsText.searcherContact(r);
  const text = `${header}\n${REQUEST_STATUS_LABEL[r.myStatus] || r.myStatus}${petPart}\n${contactLine}`;
  const options = r.myStatus === 'pending'
    ? [
        { value: `acceptRequest:${r._id}`, label: donorRequestsText.acceptLabel },
        { value: `declineRequest:${r._id}`, label: donorRequestsText.declineLabel },
      ]
    : undefined;
  return reply(text, options);
}

/**
 * Shows one page of the searcher's own searches, with a "Load more" button when
 * another page exists.
 * @param {Object} conversation Conversation document.
 * @param {number} offset Index of the first search to show.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function showSearchesPage(conversation, offset) {
  const parent = await accountService.findParent(conversation.channel, conversation.externalUserId);
  const list = parent ? await donorRequestService.listSentForSearcher(parent._id) : [];
  if (list.length === 0) return [reply(donorRequestsText.noSearches)];

  const page = list.slice(offset, offset + LIST_PAGE_SIZE);
  const replies = page.map(formatSearchItem);
  if (offset === 0) replies.unshift(reply(donorRequestsText.searchesHeading(list)));

  if (offset + LIST_PAGE_SIZE < list.length) {
    conversation.pendingListType = 'sentSearches';
    conversation.pendingListOffset = offset + LIST_PAGE_SIZE;
    replies.push(reply(donorRequestsText.morePrompt, [{ value: 'loadMore', label: donorRequestsText.loadMoreLabel }]));
  } else {
    conversation.pendingListType = null;
    conversation.pendingListOffset = 0;
  }
  return replies;
}

/**
 * Shows one page of the requests the donor has been asked about, with a "Load
 * more" button when another page exists.
 * @param {Object} conversation Conversation document.
 * @param {number} offset Index of the first request to show.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 */
async function showRequestsPage(conversation, offset) {
  const parent = await accountService.findParent(conversation.channel, conversation.externalUserId);
  const list = parent ? await donorRequestService.listReceivedForOwner(parent._id) : [];
  if (list.length === 0) return [reply(donorRequestsText.noRequests)];

  const page = list.slice(offset, offset + LIST_PAGE_SIZE);
  const replies = page.map(formatRequestItem);
  if (offset === 0) replies.unshift(reply(donorRequestsText.requestsHeading(list)));

  if (offset + LIST_PAGE_SIZE < list.length) {
    conversation.pendingListType = 'receivedRequests';
    conversation.pendingListOffset = offset + LIST_PAGE_SIZE;
    replies.push(reply(donorRequestsText.morePrompt, [{ value: 'loadMore', label: donorRequestsText.loadMoreLabel }]));
  } else {
    conversation.pendingListType = null;
    conversation.pendingListOffset = 0;
  }
  return replies;
}

/**
 * Handles the "which pet will be donating?" reply after a donor with several
 * eligible pets accepted a request.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 * @throws {Error} If the searcher cannot be notified.
 */
async function resolveDonorAcceptPetSelection(conversation, input) {
  const raw = (input.text || '').trim().toLowerCase();

  if (raw === 'cancel' || raw === 'stop' || raw === 'exit') {
    conversation.pendingAction = null;
    conversation.pendingPetIds = [];
    conversation.pendingDonorAcceptRequestId = null;
    return withNextPendingAsk(conversation, [reply(donorRequestsText.selectionCancelled)]);
  }

  const petId = matchPendingPetId(conversation, input);
  if (!petId) {
    const pets = await Pet.find({ _id: { $in: conversation.pendingPetIds || [] } }).sort({ createdAt: 1 });
    return [donorPetPrompt(pets, donorRequestsText.invalidPetSelection)];
  }

  const requestId = conversation.pendingDonorAcceptRequestId;
  conversation.pendingAction = null;
  conversation.pendingPetIds = [];
  conversation.pendingDonorAcceptRequestId = null;

  const request = await DonorRequest.findById(requestId);
  const pet = await Pet.findById(petId);
  const parent = await accountService.findParent(conversation.channel, conversation.externalUserId);
  if (!request || request.phase === 'stopped' || !pet || !parent) {
    return withNextPendingAsk(conversation, [reply(donorRequestsText.inactiveRequest)]);
  }

  await donorRequestService.recordDonorResponse(request, parent._id, { accepted: true, petId: pet._id });
  return withNextPendingAsk(conversation, [
    reply(donorRequestsText.petAccepted(pet)),
  ]);
}

/**
 * Handles the searcher's yes/no reply once their search reached its maximum
 * radius with no accepts.
 * @param {Object} conversation Conversation document.
 * @param {Object} input Normalized incoming message.
 * @return {Promise<Array<Object>>} Reply messages to send, in order.
 * @throws {Error} If a notification cannot be sent.
 */
async function resolveUnlimitedConfirm(conversation, input) {
  const result = stepTypes.validators.confirm(input, { optionsOverride: donorRequestService.UNLIMITED_CONFIRM_OPTIONS });
  if (!result.valid) {
    return [reply(donorRequestsText.unlimitedPrompt, donorRequestService.UNLIMITED_CONFIRM_OPTIONS)];
  }

  const requestId = conversation.pendingUnlimitedConfirmRequestId;
  conversation.pendingUnlimitedConfirmRequestId = null;

  const request = await DonorRequest.findById(requestId);
  if (!request) return [reply(donorRequestsText.inactiveSearch)];

  if (result.value) {
    request.phase = 'unlimited';
    await request.save();
    await donorRequestService.notifyNewDonorsInRadius(request);
    return [reply(donorRequestsText.searchExpanded)];
  }

  await donorRequestService.stopRequest(request);
  return [reply(donorRequestsText.searchDeclined)];
}

/**
 * Processes one incoming message end to end: routes it to the right handler
 * (list buttons, pending actions, global commands, the active flow or the main
 * menu) and saves the conversation.
 * @param {{channel: string, externalUserId: string, messageId:
 *     (string|undefined), text: string, payload: *, location: ?Object,
 *     attachment: ?Object}} normalized Channel-agnostic message produced by an
 *     adapter's normalizeIncoming.
 * @return {Promise<Array<Object>>} Reply messages to send, in order; empty for
 *     a duplicate webhook delivery.
 * @throws {Error} If a database, storage, OTP or notification operation fails.
 */
async function handle(normalized) {
  const { channel, externalUserId, text, payload, location, attachment, messageId } = normalized;
  const conversation = await loadOrCreateConversation(channel, externalUserId);

  if (messageId && conversation.lastMessageId === messageId) {
    return [];
  }
  if (messageId) conversation.lastMessageId = messageId;

  const lastActivity = conversation.lastInboundAt || conversation.updatedAt || conversation.createdAt;
  const expired = lastActivity && Date.now() - new Date(lastActivity).getTime() >= INACTIVITY_TIMEOUT_MS;
  conversation.lastInboundAt = new Date();

  const input = { text, payload, location, attachment };
  const command = detectGlobalCommand(text);

  let replies;

  if (command === 'RESTART' || command === 'CANCEL') {
    replies = await handleGlobalCommand(command, conversation);
  } else if (expired) {
    replies = restartConversation(conversation);
  } else if (payload === 'loadMore' && conversation.pendingListType) {
    replies = conversation.pendingListType === 'sentSearches'
      ? await showSearchesPage(conversation, conversation.pendingListOffset)
      : await showRequestsPage(conversation, conversation.pendingListOffset);
  } else if (typeof payload === 'string' && payload.startsWith('stopSearch:')) {
    const parent = await accountService.findParent(channel, externalUserId);
    replies = parent
      ? await stopSearchById(conversation, parent, payload.slice('stopSearch:'.length))
      : [reply(sharedText.profileNotFound)];
  } else if (typeof payload === 'string' && (payload.startsWith('acceptRequest:') || payload.startsWith('declineRequest:'))) {
    const accepted = payload.startsWith('acceptRequest:');
    const requestId = payload.slice(payload.indexOf(':') + 1);
    const parent = await accountService.findParent(channel, externalUserId);
    replies = parent
      ? await respondToDonorRequestId(conversation, parent, requestId, accepted)
      : [reply(sharedText.profileNotFound)];
  } else if (typeof payload === 'string' && payload.startsWith(VIEW_DOC_PREFIX)) {
    replies = await openDocument(conversation, payload);
  } else if (typeof payload === 'string' && payload.startsWith(VIEW_DOCS_PAGE_PREFIX)) {
    replies = await showDocumentsPage(conversation, payload);
  } else if (payload === 'mySearches') {
    replies = await showSearchesPage(conversation, 0);
  } else if (payload === 'myRequests') {
    replies = await showRequestsPage(conversation, 0);
  } else if (conversation.pendingDonorRequests.length > 0 && !conversation.pendingAction && !conversation.flow) {
    replies = await resolveDonorRequestResponse(conversation, input);
  } else if (conversation.pendingUnlimitedConfirmRequestId && !conversation.pendingAction && !conversation.flow) {
    replies = await resolveUnlimitedConfirm(conversation, input);
  } else if (conversation.pendingAction === 'pauseSelect' && command !== 'CANCEL') {
    replies = await resolvePauseSelection(conversation, text);
  } else if (conversation.pendingAction === 'recordsPhone' && command !== 'CANCEL') {
    replies = await resolveRecordsPhone(conversation, input);
  } else if (conversation.pendingAction === 'recordsOtp' && command !== 'CANCEL') {
    replies = await resolveRecordsOtp(conversation, input);
  } else if (conversation.pendingAction === 'uploadRecordsSelect' && command !== 'CANCEL') {
    replies = await resolveUploadPetSelection(conversation, input);
  } else if (conversation.pendingAction === 'uploadRecordsConfirm' && command !== 'CANCEL') {
    replies = await resolveUploadConfirm(conversation, input);
  } else if (conversation.pendingAction === 'uploadRecordsFile' && command !== 'CANCEL') {
    replies = await resolveUploadFile(conversation, input);
  } else if (conversation.pendingAction === 'viewRecordsSelect' && command !== 'CANCEL') {
    replies = await resolveViewPetSelection(conversation, input);
  } else if (conversation.pendingAction === 'donorAcceptPetSelect' && command !== 'CANCEL') {
    replies = await resolveDonorAcceptPetSelection(conversation, input);
  } else if (command) {
    replies = await handleGlobalCommand(command, conversation);
  } else if (conversation.flow) {
    const result = await flowEngine.advance(conversation, input);
    if (result.error) {
      replies = [flowReply(result, result.error)];
    } else if (result.done) {
      const answers = withChannelVerifiedPhone(conversation, result.answers);
      if (result.flow === 'registerDonor') {
        await persistRegisteredDonor(conversation, resolveRegisterDonorAnswers(answers));
        replies = [
          reply(
            registerDonorText.completionMessage
          ),
        ];
      } else if (result.flow === 'findDonor') {
        const statusText = await startDonorRequest(conversation, resolveFindDonorAnswers(answers));
        replies = [reply(statusText)];
      }
      flowEngine.reset(conversation);
      conversation.currentStepId = null;
    } else {
      replies = [flowReply(result)];
    }
  } else if (conversation.currentStepId !== 'menu') {
    conversation.currentStepId = 'menu';
    replies = openingReplies(conversation);
  } else {
    const result = stepTypes.validators.choice(input, MENU_STEP);
    if (!result.valid) {
      replies = [menuReply(conversation, result.error)];
    } else if (result.value === 'uploadRecords') {
      replies = await startRecordsFlow(conversation, 'upload');
    } else if (result.value === 'viewRecords') {
      replies = await startRecordsFlow(conversation, 'view');
    } else if (result.value === 'mySearches') {
      replies = await showSearchesPage(conversation, 0);
    } else if (result.value === 'myRequests') {
      replies = await showRequestsPage(conversation, 0);
    } else {
      conversation.consentAcceptedAt = conversation.consentAcceptedAt || new Date();
      const startOptions = await flowStartOptions(conversation, result.value);
      const started = await flowEngine.start(conversation, result.value, startOptions);
      replies = [flowReply(started)];
    }
  }

  await conversation.save();
  return replies;
}

module.exports = { handle, OPENING_MESSAGE, MENU_STEP };
