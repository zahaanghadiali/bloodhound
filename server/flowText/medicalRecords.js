// Edit the message wording here. Functions insert runtime details into messages.
// Keep parameter names and template expressions intact when changing the copy.
module.exports = {
  confirmUploadLabel: 'Yes please',

  declineUploadLabel: 'Not now',

  whatsappProfileNotFound: "We couldn't find a donor profile linked to this WhatsApp number. Register your pet first, then come back.",

  phonePrompt: "What's the phone number on your Bloodhound profile (with country code, e.g. +91 98765 43210)? 📞",

  phoneErrorPrompt: (result) => `${result.error}\n\nWhat's the phone number on your Bloodhound profile (with country code, e.g. +91 98765 43210)? 📞`,

  phoneProfileNotFound: "We couldn't find a donor profile with that phone number. Register your pet first, then come back.",

  devCodeHint: (devCode) => ` 🧪 Dev mode — your code is ${devCode}`,

  phoneCodeSent: (maskPhone, result, hint) => `We just texted a 6-digit code to ${maskPhone(result.value)}.${hint}\n\nEnter the code below, or type "resend" if it doesn't arrive.`,

  resentDevCodeHint: (result) => ` 🧪 Dev mode — your code is ${result.devCode}`,

  codeResent: (maskPhone, conversation, hint) => `Sent a new code to ${maskPhone(conversation.pendingPhone)}.${hint}`,

  invalidCode: 'Please enter the numeric code we sent you, or type "resend".',

  otpErrorPrompt: (result) => `${result.error}\n\nEnter the code below, or type "resend" if it doesn't arrive.`,

  profileRemoved: "That profile isn't there anymore — please try again.",

  noPets: "We couldn't find a pet on that profile yet.",

  petUploadVerb: 'are these files for',

  petViewVerb: 'would you like to see',

  petLabel: (p) => `${p.species === 'dog' ? '🐶' : '🐱'} ${p.name || 'Unnamed'}`,

  numberedPetList: (pets) => `\n${pets.map((p, i) => `${i + 1}. ${p.name || 'Unnamed'}`).join('\n')}\n\nPick one below or reply with a number.`,

  petSelectionPrompt: (prefix, verb, numbered) => `${prefix ? `${prefix}\n\n` : ''}Which pet ${verb}?${numbered}\n\nType "cancel" to back out.`,

  petListButton: 'View Pets',

  invalidPetSelection: "Sorry, I didn't catch which pet.",

  uploadConfirmation: (pet) => `I can add files to ${pet.name || 'your pet'}'s medical records.\nWant me to go ahead?`,

  cancelled: 'Okay, cancelled.',

  petNotFound: "Couldn't find that pet.",

  retryUploadConfirmation: 'Want me to add files to their medical records?',

  uploadDeclined: 'No problem — send "upload medical records" any time.',

  uploadPrompt: 'Great — attach a file (PDF, DOCX, JPG or PNG). Send as many as you like, then type "done".',

  uploadComplete: 'All set — those files are now on their profile. 🐾',

  attachmentRequired: 'Please attach a file (PDF, DOCX, JPG or PNG), or type "done" when finished.',

  uploadFailed: 'Something went wrong — let\'s start over. Send "upload medical records" to try again.',

  defaultFilename: 'Uploaded file',

  fileAdded: (filename) => `Added ${filename}. ✅ Attach another file, or type "done" when finished.`,

  unnamedPet: 'This pet',

  noDocuments: (name) => `${name} has no medical records on file yet. Send "upload medical records" to add some.`,

  verifiedLabel: '✅ Verified',

  pendingReviewLabel: '🕓 Pending review',

  moreFilesLabel: '➡️ More files',

  moreFilesDescription: (docs, next) => `${docs.length - next} more`,

  pageRange: (start, next) => ` — showing ${start + 1}–${next}`,

  documentsPrompt: (name, docs, range) => `${name}'s medical records (${docs.length})${range}.\nPick a file to open it.`,

  filesListButton: 'View Files',

  expiredList: 'That list is out of date — send "view medical records" to see the latest.',

  documentUnavailable: (doc) => `${doc.filename} can't be opened in this chat — you can view it from your pet's files on the Bloodhound website.`,

  documentCaption: (doc) => `📄 ${doc.filename}`,
};
