/**
 * English copy, the source of truth for keys and `{{params}}`. Every other
 * locale must have every key; locales.test.ts checks they match.
 *
 * Keys are flat, dot-namespaced and snake_case, as in DIMO Driver. Plurals use
 * i18next suffixes (`_one`, `_other`); Japanese and Chinese have only
 * `_other`, and Spanish adds `_many`. Tags such as `<terms>…</terms>` are
 * filled by <Trans> with links.
 */
const en = {
  // App shell
  'app.document_title': 'Login with DIMO',
  'app.document_title_brand': 'Sign in with {{name}}',
  'app.logo_alt': '{{name}} logo',
  'app.language': 'Language',

  // Shared actions and words
  'common.back': 'Back',
  'common.cancel': 'Cancel',
  'common.continue': 'Continue',
  'common.close': 'Close',
  'common.clear': 'Clear',
  'common.try_again': 'Try again',
  'common.log_out': 'Log out',
  'common.back_to_app': 'Back to {{appName}}',
  'common.select_placeholder': 'Select',
  'common.search_placeholder': 'Type to search…',
  'common.app_developer_fallback': 'the application developer',
  'common.error_detail': 'Details: {{detail}}',

  // Loading
  'loading.waiting_for_credentials': 'Getting things ready…',
  'loading.still_working': 'Still working…',
  'loading.almost_there': 'Hang tight, almost there',

  // Sign-in titles
  'signin.title_brand': 'Sign in with {{brandName}}',
  'signin.title_default': 'Sign in with DIMO',
  'signin.title_alt': 'Log in to {{appName}} with DIMO',

  // Email
  'email.invalid': 'Please enter a valid email',

  // Legal notice
  'legal.notice_brand':
    'By continuing you agree to {{brandName}}’s <privacy>Privacy Policy</privacy> and <terms>Terms of Service</terms>',
  'legal.notice':
    'By continuing you agree to our <privacy>Privacy Policy</privacy> and <terms>Terms of Service</terms>',

  // Configuration errors shown before any flow starts
  'error.missing_client_id.title': 'Missing client ID',
  'error.missing_client_id.message':
    'The app didn’t send a client ID. Please contact the app’s developer.',
  'error.missing_redirect_uri.title': 'Missing redirect URI',
  'error.missing_redirect_uri.message':
    'The app didn’t send a redirect URI. Please ask {{appName}} to set up a valid redirect URI.',
  'error.untrusted_return.title': 'This sign-in can’t be finished here',
  'error.untrusted_return.message':
    'It wasn’t started in this window. Go back to the app and sign in from there.',
  'error.untrusted_caller.title': 'This page can’t open this sign-in',
  'error.untrusted_caller.message':
    'Only {{appName}}’s own site can open it. Go to {{appName}} and start from there.',
  'error.invalid_credentials.title': 'This app isn’t set up correctly',
  'error.invalid_credentials.message':
    'Its DIMO credentials couldn’t be verified, so you can’t sign in or share from here. Please contact the app’s support team.',
  'error.credentials_unavailable.title': 'We couldn’t check this app',
  'error.credentials_unavailable.message':
    'DIMO didn’t answer when we tried to verify it. Check your connection and start again from the app.',
  'error.app_profile_missing.message':
    'It hasn’t published its name and redirect URIs on DIMO, so you can’t sign in or share from here. Please contact the app’s support team.',
  'error.app_profile_invalid.message':
    'The name or redirect URIs it published on DIMO aren’t valid, so you can’t sign in or share from here. Please contact the app’s support team.',
  'error.redirect_unpublished.message':
    'It asked to send you back to an address it hasn’t published on DIMO, so you can’t sign in or share from here. Please contact the app’s support team.',
  'error.jkt_invalid.message':
    'It didn’t send a valid key for this sign-in, so you can’t sign in from here. Please contact the app’s support team.',
  'error.missing_transaction_data.title': 'Missing transaction data',
  'error.missing_transaction_data.message':
    'The app didn’t send a transaction to sign. Check the configuration and reload.',
  'error.missing_message_data.title': 'Missing message data',
  'error.missing_message_data.message':
    'The app didn’t send a message to sign. Check the configuration and reload.',
  'error.invalid_message.title': 'Invalid message',
  'error.invalid_message.message': 'The message to sign must be a non-empty string.',
  'error.invalid_hash.title': 'Invalid hash',
  'error.invalid_hash.message': 'A hex message must be a 0x-prefixed 32-byte hash.',
  'error.reserved_message.title': 'This message can’t be signed here',
  'error.reserved_message.message':
    'It’s a DIMO sign-in or sharing agreement, which only DIMO asks you to sign. {{appName}} can’t ask for it.',
  'error.missing_permissions.title': 'Missing permissions',
  'error.missing_permissions.message': 'The app didn’t say which permissions it needs.',
  'error.invalid_permissions_format.title': 'Invalid permissions format',
  'error.invalid_permissions_format.message':
    'Permissions must be a string of 0s and 1s, at most {{max}} characters long.',
  'error.screen_load.title': 'This screen didn’t load',
  'error.screen_load.message': 'Check your connection and start again from the app.',

  // Why a shared vehicle's current terms couldn't be carried into an update
  'grant_unreadable.retry':
    'Couldn’t read the current sharing terms for {{vehicle}}. Try again.',
  'grant_unreadable.unknown_permissions':
    'Couldn’t read the current sharing terms for {{vehicle}}. They use permissions this version of DIMO can’t carry over.',
  'grant_unreadable.unverified_storage':
    'Couldn’t read the current sharing terms for {{vehicle}}. They’re stored somewhere DIMO can’t verify.',
  'grant_unreadable.other_app':
    'Couldn’t read the current sharing terms for {{vehicle}}. They don’t match this app.',
  'vehicle.fallback_name': 'vehicle {{tokenId}}',

  // Permissions, as people see them. Keys follow the SDK's Permission enum.
  'permission.GetNonLocationHistory.label': 'Vehicle data',
  'permission.GetNonLocationHistory.description':
    'Odometer, fuel, battery and other readings. No location.',
  'permission.ExecuteCommands.label': 'Lock and unlock',
  'permission.ExecuteCommands.description': 'Lock and unlock your vehicle remotely.',
  'permission.ExecuteCommands.caution': 'Can control your vehicle',
  'permission.GetCurrentLocation.label': 'Current location',
  'permission.GetCurrentLocation.description': 'Where your vehicle is right now.',
  'permission.GetLocationHistory.label': 'Location history',
  'permission.GetLocationHistory.description':
    'Where your vehicle has been, including past trips.',
  'permission.GetVINCredential.label': 'Credentials',
  'permission.GetVINCredential.description':
    'Verified records about your vehicle, such as its VIN.',
  'permission.GetLiveData.label': 'Live data',
  'permission.GetLiveData.description': 'Readings from your vehicle as they happen.',
  'permission.GetRawData.label': 'Raw data',
  'permission.GetRawData.description': 'Unprocessed data straight from your vehicle.',
  'permission.GetApproximateLocation.label': 'Approximate location',
  'permission.GetApproximateLocation.description':
    'The area your vehicle is in, not its exact spot.',
  'permission.unknown.label': 'Permission {{id}}',

  // Documents (cloudEvent agreements)
  'document.vehicle': 'Vehicle documents',
  'document.vehicle.description':
    'Registration, insurance and other documents for the vehicles you share.',
  'document.driver': 'Driver documents',
  'document.driver.description':
    'Your driver’s license and other documents you’ve added to DIMO.',
  'document.raw_vehicle': 'Original vehicle document files',
  'document.raw_vehicle.description':
    'The photos and PDFs you uploaded for vehicle documents.',
  'document.raw_driver': 'Original driver document files',
  'document.raw_driver.description':
    'The photos and PDFs you uploaded for driver documents.',
  'document.other': 'Other files',

  // Sharing period
  'share_end.until': 'Until {{date}}',
  'share_end.no_end': 'No end date',

  // Signing in
  'signin.subtitle': 'to continue to {{appName}}',
  'signin.choose_title': 'Choose an account',
  'signin.remove_account': 'Remove {{email}} from this device',
  'signin.back_to_accounts': 'Back to accounts',
  'signin.email_label': 'Email',
  'signin.email_placeholder': 'you@example.com',
  'signin.continue': 'Continue',
  'signin.continue_as': 'Continue as {{email}}',
  'signin.other_account': 'Use another account',
  'signin.or': 'or',
  'signin.google': 'Continue with Google',
  'signin.apple': 'Continue with Apple',
  'signin.passkey': 'Sign in with a passkey',
  'signin.use_phone': 'Use phone number',
  'signin.use_email': 'Use email',
  'signin.signing_in': 'Signing you in…',
  'signin.error.details': 'Couldn’t get your account details. Try again.',
  'signin.error.oauth': 'Couldn’t finish signing in with Google or Apple. Try again.',
  'signin.error.storage':
    'This browser is blocking site storage, which this step needs. Allow it and try again.',
  'signin.error.no_email':
    'That account didn’t share an email address with DIMO. Try another way to sign in.',
  'signin.error.passkey_unknown':
    'We couldn’t find an account for that passkey. Enter your email to sign in.',
  'signin.error.passkey': 'Couldn’t use your passkey. Try again or enter your email.',
  'signin.error.passkey_other_account':
    'That passkey is for another account. Use the code, or a passkey for {{email}}.',
  'signin.error.not_ready': 'Your account isn’t ready yet. Try again.',
  'signin.error.email_unverified':
    'That account’s email isn’t verified. Verify it with the provider, or sign in another way.',

  // Passkeys and email codes
  'passkey.title': 'Confirm it’s you',
  'passkey.body': 'Use the passkey for {{email}}: your fingerprint, face or device PIN.',
  'passkey.waiting': 'Waiting for your passkey…',
  'passkey.cta': 'Use passkey',
  'passkey.email_code': 'Email me a code instead',
  'passkey.cancelled': 'The passkey request was closed or timed out.',
  'passkey.error': 'Couldn’t sign in with your passkey. Try again or use an email code.',
  'otp.title': 'Enter the code we emailed you',
  'otp.body':
    'We sent a 6-digit code to {{email}}. It expires in 5 minutes; check your spam folder if you don’t see it.',
  'otp.title_sms': 'Enter the code we texted you',
  'otp.body_sms': 'We texted a 6-digit code to the phone number on your account.',
  'otp.text_instead': 'Text me a code instead',
  'otp.email_instead': 'Email me a code instead',
  'otp.other_email': 'Use another email',
  'otp.use_passkey': 'Use a passkey instead',
  'phone.title': 'Add a phone number',
  'phone.why':
    'Sign in with a code by text message when you don’t have your email at hand.',
  'phone.number_label': 'Phone number',
  'phone.send': 'Text me a code',
  'phone.change_number': 'Use another number',
  'phone.not_now': 'Not now',
  'phone.error': 'Couldn’t add your phone number. Try again.',
  'phone.us_ca_hint':
    'US and Canada numbers only for now. Message and data rates may apply.',
  'phone.error_incomplete': 'Enter a 10-digit US or Canada number.',
  'phone.error_country':
    'We can’t text numbers in this country yet. Use your email instead.',
  'phone.error_locked': 'Too many codes for this number.',
  'phone.error_locked_next': 'Try again in {{time}}, or use your email.',
  'phone.error_off': 'We can’t text codes right now.',
  'phone.error_off_next': 'Use your email instead.',
  'phone.error_refused': 'We couldn’t text this number.',
  'phone.error_refused_next':
    'Landlines and some internet numbers don’t get texts. Use your email instead.',
  'phone.add_later': 'You can add a number later.',
  'phone.adding': 'Adding your phone number…',
  'phone.email_title': 'What’s your email?',
  'phone.email_body':
    '{{phone}} isn’t on a DIMO account yet. Enter your email to find your account or create one.',
  'phone.replace_title': 'Replace your phone number?',
  'phone.replace_body':
    'Your account already has a number ending in {{last2}}. An account can have one number.',
  'phone.replace_use': 'Use {{phone}}',
  'phone.replace_keep': 'Keep the number ending in {{last2}}',
  'phone.move_title': 'This number is on another account',
  'phone.move_body':
    'Move {{phone}} to this account? The other account won’t be able to sign in with it or get texts on it. We’ll email its owner.',
  'phone.move_yes': 'Move it here',
  'phone.moved_today_title': 'This number was already moved today',
  'phone.moved_today_body':
    '{{phone}} can move once a day. Try again tomorrow, or use another number. You’re still signed in.',
  'phone.added_title': 'Phone number added',
  'phone.added_body': 'You can now sign in with {{phone}}.',
  'phone.added_moved': 'We took this number off the other account and emailed its owner.',
  'phone.expired_title': 'Confirm your number again',
  'phone.expired_body':
    'You’re signed in, but the code for {{phone}} has expired. We’ll text you a new one.',
  'phone.unavailable_title': 'We couldn’t add your number',
  'phone.unavailable_body':
    'You’re signed in, but we couldn’t add {{phone}} just now. Try again with a new code, or add it later.',
  'number.why':
    'Use it to sign in and, if you agree, to get updates about your vehicles.',
  'number.why_none':
    'Sign in with a code by text message, and get updates about your vehicles if you want them.',
  'number.none': 'There’s no phone number on your account.',
  'number.open': 'Continue to see your number',
  'number.again': 'Confirm it’s you to go on.',
  'number.confirmed': 'Confirmed {{date}}',
  'number.not_confirmed': 'Not confirmed',
  'number.texts': 'Vehicle updates by text',
  'number.texts_rates': 'Message and data rates may apply.',
  'number.texts_stopped':
    'You replied STOP. To turn texts back on, text START to (248) 218-9490.',
  'number.texts_error': 'We couldn’t save your choice about texts. Try again.',
  'number.change': 'Change number',
  'number.remove': 'Remove number',
  'number.keep': 'Keep it',
  'number.remove_title': 'Remove {{phone}}?',
  'number.remove_title_unnamed': 'Remove your phone number?',
  'number.remove_body':
    'You won’t be able to sign in with it, and texts from DIMO will stop. You can still sign in with {{email}}.',
  'number.error_remove': 'Couldn’t remove your number. Try again.',
  'number.error_remove_support': 'We can’t remove your number.',
  'number.remove_unknown':
    'We couldn’t check whether your number was removed. Try again to see.',
  'number.error_load': 'Couldn’t load your phone number. Try again.',
  'sms_consent.title': 'Text me about my vehicles',
  'sms_consent.text':
    'I agree to receive text messages from DIMO about my vehicles and my AI assistant conversations at this number. Message frequency varies. Msg & data rates may apply. Reply STOP to opt out, HELP for help. Consent is not a condition of purchase. See our <termsLink>Terms of Service</termsLink> and <privacyLink>Privacy Policy</privacyLink>.',
  'sms_consent.on':
    'Vehicle updates by text are on for {{phone}}. You can turn them off in settings.',
  'sms_consent.stopped':
    'Vehicle updates are off for this number because it replied STOP. To turn them back on, text START to (248) 218-9490.',
  'sms_consent.not_saved':
    'We couldn’t save your choice about texts. You can turn them on later in the DIMO app.',
  'otp.in_seconds': 'in {{seconds}} s',
  'otp.label': 'Verification code',
  'otp.digit_label': 'Digit {{index}} of 6',
  'otp.verify': 'Verify',
  'otp.verifying': 'Verifying…',
  'otp.resend': 'Send a new code',
  'otp.resent': 'A new code is on its way.',
  'otp.error.send': 'Couldn’t send a code. Try again.',
  'otp.error.verify': 'That code didn’t work. Check it and try again.',
  'otp.error.try_again': 'Couldn’t sign you in just now. Try again.',
  'otp.error.passkey_unknown':
    'That passkey isn’t one we know. Use the code we sent instead.',
  'otp.error.passkey': 'Couldn’t use your passkey. Try again, or use the code we sent.',
  'otp.body_phone': 'We sent a 6-digit code to {{phone}}. It expires in 5 minutes.',
  'otp.use_email': 'Use email instead',
  'otp.contact_support': 'Contact support',
  'otp.error.used': 'That code didn’t work three times.',
  'otp.error.used_next': 'Send a new code to keep going.',
  'otp.error.locked': 'Too many tries. Try again in {{time}}.',
  'otp.error.locked_next': 'Or sign in with your email.',
  'otp.error.support': 'We can’t sign you in with this number.',
  'otp.error.support_next': 'Contact DIMO support so we can fix it.',
  'signup.relay.title': 'Apple is hiding your email',
  'signup.relay.body':
    'You’re signing in with {{email}}, an address Apple made to hide yours. This creates a new DIMO account, separate from any account you have under your own email. Vehicles and shares stay with the account they’re in.',
  'signup.relay.create': 'Create a new account',
  'signup.relay.use_email': 'Use my email instead',
  'signup.relay.hint':
    'To share your own email through Apple, stop using Sign in with Apple for DIMO in your Apple Account settings, then try again.',
  'create.title': 'Create a passkey',
  'create.body': 'Your DIMO account signs in with a passkey instead of a password.',
  'create.benefit_biometric': 'Sign in with your fingerprint, face or device PIN',
  'create.benefit_nothing_to_remember': 'Nothing to remember or type',
  'create.benefit_phishing': 'Can’t be phished or reused on other sites',
  'create.cta': 'Create passkey',
  'create.creating': 'Creating your account. This can take a minute.',
  'create.error': 'Couldn’t create your account. Try again.',
  'create.error_support':
    'We can’t sign you in or create an account with this email. Please contact DIMO support.',
  'passkey_offer.title': 'Sign in faster next time',
  'passkey_offer.body':
    'Add a passkey for {{email}} on this device. Next time, sign in with your fingerprint, face or device PIN instead of a code.',
  'passkey_offer.add': 'Add a passkey',
  'passkey_offer.adding': 'Adding your passkey…',
  'passkey_offer.not_now': 'Not now',
  'passkey_offer.added': 'Passkey added.',
  'passkey_offer.exists': 'This device already has a passkey for {{email}}.',
  'passkey_offer.error': 'Couldn’t add a passkey. You can keep using email codes.',

  // Plain sign-in done, and signing out
  'login_done.title': 'You’re signed in',
  // An app DID's plain login: its sign-in code (APP_SIGN_IN)
  'app_sign_in.loading': 'Signing you in to {{appName}}…',
  'app_sign_in.error.title': 'Couldn’t sign you in to {{appName}}',
  'app_sign_in.error.body': 'Check your connection and try again.',
  'app_sign_in.refused':
    'DIMO wouldn’t sign you in to this app. Please contact the app’s support team.',
  'account.signed_in_as': 'Signed in as {{email}}',
  'logout.signing_out': 'Signing out…',

  // Email sharing, as a switch row
  // The email as part of the app's request
  'email.item': 'Email address',
  'request.about_you': 'About you',
  'request.about_vehicles': 'About your vehicles',
  'consent.title': 'Continue to {{appName}}',
  'consent.optional':
    '{{appName}} would like your email address. You can continue without sharing it.',
  'consent.required': '{{appName}} needs your email address to continue.',
  'consent.share_and_continue': 'Share and continue',
  'email.share_title': 'Share my email with {{appName}}',
  'email.required': 'Required',

  // Sharing vehicles
  'share.title': '{{appName}} wants access to your vehicles',
  'share.access_label': 'Access requested',
  'share.also_asks': 'Now also asks for {{list}}',
  'share.permissions_hint': 'Tap an item to leave it out of this share.',
  'share.details': 'Details',
  'share.details_label': 'What’s included and full terms',
  'share.vehicles_heading': 'Your vehicles',
  'share.select_all': 'Select all',
  'share.select_page': 'Select page',
  'share.deselect_all': 'Deselect all',
  'share.group.ready': 'Ready to share',
  'share.group.shared': 'Already shared',
  'share.group.unsupported': 'Can’t be shared',
  'share.add_vehicle': 'Add a vehicle',
  'share.unsupported.vehicles': '{{appName}} asked for specific vehicles only.',
  'share.unsupported.makes': '{{appName}} works only with {{makes}} vehicles.',
  'share.unsupported.powertrains':
    '{{appName}} works only with {{powertrains}} vehicles.',
  'share.unsupported.makes_powertrains':
    '{{appName}} works only with {{powertrains}} vehicles from {{makes}}.',
  'share.cta.select': 'Select a vehicle',
  'share.cta.share_one': 'Share 1 vehicle',
  'share.cta.share_other': 'Share {{count}} vehicles',
  'share.cta.update_one': 'Update 1 vehicle',
  'share.cta.update_other': 'Update {{count}} vehicles',
  'share.cta.mixed': 'Share {{share}} · Update {{update}}',
  'share.hint.select': 'Choose at least one vehicle to share.',
  'share.hint.permissions': 'Turn on at least one item to share.',
  'share.hint.not_only_documents':
    'Documents can’t be shared on their own. Turn on at least one other item.',
  'share.sharing': 'Sharing…',
  'share.keep_open':
    'Keep this window open until sharing is done. It takes a few seconds per vehicle.',
  'share.error.title': 'Couldn’t share your vehicles',
  'share.error.body': 'Nothing was shared. Check your connection and try again.',
  'share.sign_in_error.body': 'Your vehicles are shared. Try again to finish signing in.',
  'share.load_error.title': 'Couldn’t load your vehicles',
  'share.load_error.body': 'Check your connection and try again.',
  'share.empty.title': 'No vehicles connected yet',
  'share.empty.body': 'Connect a vehicle in the DIMO app, then come back to share it.',
  'share.empty.body_connect':
    'Connect a Tesla here with its Tesla account. Other vehicles are connected in the DIMO app.',
  'share.all_shared.title': 'All your vehicles are already shared',
  'share.all_shared.body':
    'There’s nothing new to share. You can manage each vehicle below.',
  'store.app_store': 'App Store',
  'store.google_play': 'Google Play',
  'pager.page': 'Page {{page}}',
  'pager.previous': 'Previous',
  'pager.next': 'Next',

  // Powertrains, as they fit share.unsupported.* ("… with electric vehicles")
  'powertrain.BEV': 'electric',
  'powertrain.PHEV': 'plug-in hybrid',
  'powertrain.HEV': 'hybrid',
  'powertrain.ICE': 'gas',
  'powertrain.FCEV': 'hydrogen fuel cell',

  // A vehicle in a list
  'vehicle.name': '{{year}} {{make}} {{model}}',
  'vehicle.id': 'ID {{id}}',
  'vehicle.not_shared': 'Not shared yet',
  'vehicle.shared': 'Shared',
  'vehicle.shared_until': 'Shared until {{date}}',
  'vehicle.shared_no_end': 'Shared, no end date',
  'vehicle.needs_update': 'Needs update',
  'vehicle.adds': 'Adds {{list}}',
  'vehicle.removes': 'Removes {{list}}',
  'vehicle.unsupported': 'Not supported by this app',
  'vehicle.checking': 'Checking sharing terms…',
  'vehicle.manage': 'Manage',
  'vehicle.manage_label': 'Manage sharing for {{vehicle}}',
  'chip.new': 'New',
  'chip.updated': 'Updated',
  'chip.stopped': 'Stopped',
  'chip.not_updated': 'Not updated',

  // The terms sheet behind "Details"
  'terms.title': 'What’s included',
  'terms.access': 'Access',
  'terms.duration': 'How long',
  'terms.duration_until':
    'Access ends on {{date}}. You can stop sharing sooner at any time.',
  'terms.full': 'Full terms',

  // Managing one shared vehicle
  'manage.status': 'Shared with {{appName}}',
  'manage.until': 'Until {{date}}',
  'manage.no_end': 'No end date',
  'manage.access_heading': 'What {{appName}} can access',
  'manage.update_title': '{{appName}} is asking for more access',
  'manage.update_body': 'Updating adds {{list}}. Everything else stays the same.',
  'manage.update_remove_body':
    'Updating adds {{added}} and removes {{removed}}. Everything else stays the same.',
  'manage.remove_title': 'Some access is switched off',
  'manage.remove_body': 'Updating removes {{list}}. Everything else stays the same.',
  'manage.update_note': 'After the update it stays shared until {{date}}.',
  'manage.update_note_no_end': 'After the update it stays shared with no end date.',
  'manage.extend_note': 'Extending keeps this vehicle shared until {{date}}.',
  'manage.no_end_note': 'Shared with no end date. Stop sharing whenever you like.',
  'manage.extend': 'Extend 1 year',
  'manage.update': 'Update permissions',
  'manage.stop': 'Stop sharing',
  'manage.busy.revoke': 'Stopping…',
  'manage.busy.extend': 'Extending…',
  'manage.busy.update': 'Updating…',
  'manage.error.title': 'Couldn’t change sharing',
  'manage.error.body': 'Nothing changed. Check your connection and try again.',
  // Cars on the org host
  'cars.grantee': 'Access goes to',
  'share.signs_in_to': 'Also signs you in to',
  'cars.abilities': 'What it can read',
  'cars.ability.location_precise': 'Precise location',
  'cars.ability.events': 'Vehicle events',
  'cars.unfinished': 'Not finished',
  'cars.finish': 'Finish',
  'cars.finish_label': 'Finish {{vehicle}}',
  'cars.finish_error': 'Couldn’t finish the vehicle',
  'cars.adding': 'Adding…',
  'cars.add_error': 'Couldn’t add a vehicle',
  'cars.empty': 'No vehicles yet. Add one to share it.',
  'cars.refused': 'This request asks for {{name}}, which can’t be shared here.',
  'cars.refused_none': 'This request doesn’t say what to share.',
  'cars.access_heading': 'Who has access',
  'cars.access_none': 'No one else has access.',
  'cars.access_error': 'Couldn’t load who has access',
  'cars.name': 'Name',
  'cars.name_required': 'Enter a name',
  'cars.vin_invalid': 'This isn’t a valid VIN',
  'cars.no_match': 'No match found',
  'cars.more': 'Show more',
  'cars.save_error': 'Couldn’t save the vehicle’s name',
  'cars.save_error_body':
    'The vehicle was added without it. Try again, or go back to keep it as it is.',
  'cars.deleted_soft': 'Deleted, history kept',
  'cars.deleted_hard': 'Deleted',
  'cars.sold': 'Sold',
  // Deleting a car on the org host
  'car_delete.action': 'Delete vehicle',
  'car_delete.title': 'Delete {{vehicle}}',
  'car_delete.choose': 'Choose what happens to its data.',
  'car_delete.soft.title': 'Keep history for apps I shared with',
  'car_delete.soft.body':
    'Apps you shared this vehicle with keep its data up to the deletion. Their live access stops.',
  'car_delete.hard.title': 'Delete everything',
  'car_delete.hard.body':
    'Every app, and you, lose all access to this vehicle’s data from your ownership, and the stored data is erased.',
  'car_delete.note':
    'Data from before you owned this vehicle isn’t affected. Deleting can’t be undone, and keeping history can’t be changed to deleting everything later.',
  'car_delete.prior_eras':
    'Data from your earlier ownership periods of this vehicle (for example, before a key change or before you bought it back) won’t be erased.',
  'car_delete.prior_eras_unknown':
    'We couldn’t check for data from your earlier ownership periods of this vehicle (for example, before a key change or before you bought it back). Any there is won’t be erased.',
  'car_delete.checking': 'Checking…',
  'car_delete.check_error': 'Couldn’t check this vehicle',
  'car_delete.confirm.title': 'Delete {{vehicle}}?',
  'car_delete.confirm.body': 'You chose “{{choice}}”. This can’t be undone.',
  'car_delete.confirm.keep': 'Keep vehicle',
  'car_delete.deleting': 'Deleting…',
  'car_delete.done.title': 'Vehicle deleted',
  'car_delete.done.soft':
    'Apps you shared it with keep its history up to now. Their live access has stopped.',
  'car_delete.done.hard':
    'No one can reach its data from your ownership, and the stored data will be erased.',
  'car_delete.done_action': 'Done',
  'car_delete.already.title': 'This vehicle was already deleted',
  'car_delete.already.soft':
    'It was deleted with its history kept for apps you shared it with.',
  'car_delete.already.hard': 'Everything from your ownership was deleted.',
  'car_delete.not_controlled.title': 'This vehicle can’t be deleted here',
  'car_delete.not_controlled.body':
    'It isn’t yours any more: it was sold or transferred.',
  'car_delete.incomplete.title': 'The deletion isn’t confirmed yet',
  'car_delete.incomplete.body':
    'It was sent but not confirmed, so the vehicle may already be deleted. Try again to finish it.',
  'car_delete.stale.title': 'The vehicle changed while it was being deleted',
  'car_delete.stale.body':
    'This deletion didn’t apply. Continue to check the vehicle again.',
  'car_delete.clock.title': 'Couldn’t match the time with the server',
  'car_delete.clock.body':
    'Nothing was deleted. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
  'car_delete.error.title': 'Couldn’t delete the vehicle',
  'car_delete.error.body': 'Nothing was deleted. Check your connection and try again.',
  'car_delete.not_now': 'Not now',
  'car_delete.custody_missing.title': 'This vehicle’s key isn’t in your account',
  'car_delete.custody_missing.body':
    'It may have been sold, or its key moved to another account. Nothing was deleted.',
  'car_delete.unknown.title': 'Couldn’t find this vehicle in your account',
  'car_delete.unknown.body': 'Nothing was deleted.',
  'car_delete.cancelled': 'Cancelled. Nothing was deleted.',
  'stop.title': 'Stop sharing this vehicle?',
  'stop.body':
    '{{appName}} will lose access to your {{vehicle}}. You can share it again anytime.',
  'stop.confirm': 'Stop sharing',
  'stop.keep': 'Keep sharing',

  // Done screens after sharing
  'success.shared_title_one': 'Shared 1 vehicle with {{appName}}',
  'success.shared_title_other': 'Shared {{count}} vehicles with {{appName}}',
  'success.shared_body_one': '{{appName}} can access it until {{date}}.',
  'success.shared_body_other': '{{appName}} can access them until {{date}}.',
  'success.shared_body_no_end_one': '{{appName}} can access it until you stop sharing.',
  'success.shared_body_no_end_other':
    '{{appName}} can access them until you stop sharing.',
  'success.updated_title_one': 'Updated sharing for 1 vehicle',
  'success.updated_title_other': 'Updated sharing for {{count}} vehicles',
  'success.updated_body': '{{appName}} now has the access it asked for.',
  'success.extended_title': 'Sharing extended',
  'success.extended_body':
    'Your {{vehicle}} stays shared with {{appName}} until {{date}}.',
  'success.stopped_title': 'Sharing stopped',
  'success.stopped_body': '{{appName}} no longer has access to your {{vehicle}}.',
  'success.skipped_title_one': '1 vehicle wasn’t updated',
  'success.skipped_title_other': '{{count}} vehicles weren’t updated',
  'success.skipped_body_one':
    'It’s still shared as before. You can update it later from the vehicle list.',
  'success.skipped_body_other':
    'They’re still shared as before. You can update them later from the vehicle list.',
  // Sharing account documents
  'docs.title': '{{appName}} wants access to your documents',
  'docs.allow': 'Allow access',
  'docs.error.title': 'Couldn’t share your documents',
  'docs.error.body': 'Nothing was shared. Check your connection and try again.',
  'success.docs_title': 'Documents shared with {{appName}}',
  'success.docs_body': '{{appName}} can see your driver documents until {{date}}.',
  'success.docs_body_no_end':
    '{{appName}} can see your driver documents until you stop sharing.',
  // Importing insurance from the insurer, on the document consent screen
  'insurance.title': 'Add your insurance card',
  'insurance.body':
    'Import your insurance card and policy documents directly from your insurer.',
  'insurance.import': 'Import from your insurer',
  'insurance.importing.title': 'Importing your insurance documents…',
  'insurance.importing.body': 'This usually takes less than a minute.',
  'insurance.importing.slow':
    'This is taking longer than usual. You can continue; the documents will be added to your DIMO glovebox when your insurer sends them.',
  'insurance.allow_hint':
    'You can allow access once your insurance documents finish importing.',
  'insurance.imported.title': 'Insurance documents added',
  'insurance.imported.body_one':
    '{{count}} document is now in your DIMO glovebox, ready to share.',
  'insurance.imported.body_other':
    '{{count}} documents are now in your DIMO glovebox, ready to share.',
  'insurance.none.title': 'No auto insurance found',
  'insurance.none.body':
    'We didn’t find an auto policy with that insurer. Try another insurer account.',
  'insurance.done': 'Done',
  'insurance.unavailable': 'Insurance import is unavailable right now.',
  'insurance.error.not_authenticated':
    'We couldn’t sign in to your insurer with those details. Please try again.',
  'insurance.error.insufficient_credentials':
    'Your insurer needs more details to sign in. Please try again.',
  'insurance.error.identity_verification':
    'Identity verification with your insurer wasn’t completed. Please try again.',
  'insurance.error.provider':
    'Your insurer isn’t responding right now. Please try again later.',
  'insurance.error.connect':
    'Something went wrong connecting your insurer. Please try again.',
  'insurance.error.import_failed': 'Importing your insurance documents failed.',
  'insurance.error.reconnect':
    'Your insurer needs you to sign in again. Import from your insurer to reconnect.',
  'insurance.error.session_expired':
    'Your DIMO session expired. Sign in again to finish importing.',
  'insurance.error.unreachable':
    'We couldn’t reach DIMO to import your documents. Please try again.',
  'insurance.error.not_available': 'Insurance import isn’t available right now.',
  // Transactions and message signing
  'tx.title': 'Approve a transaction',
  'tx.warning_title': 'Only approve if you trust {{appName}}',
  'tx.warning_body':
    '{{host}} is asking you to sign a non-standard transaction from your DIMO account.',
  'tx.function': 'Function',
  'tx.parameters': 'Parameters',
  'tx.none': 'None',
  'tx.address': 'Contract',
  'tx.value': 'Value',
  'tx.approve': 'Approve',
  'tx.approving': 'Approving…',
  'tx.reject': 'Reject',
  'tx.error': 'Couldn’t complete the transaction. Try again.',
  'tx.done_title': 'Transaction complete',
  'tx.done_body': 'It went through and {{appName}} has the details.',
  'tx.view': 'View transaction',
  'tx.missing.title': 'Transaction not completed',
  'tx.missing.body': 'There’s no transaction to show. It may not have gone through.',
  'sign.title': 'Sign a message',
  'sign.warning_title': 'Only sign if you trust {{appName}}',
  'sign.warning_body':
    '{{host}} is asking you to sign a message. The signature proves you control this DIMO account.',
  'sign.message': 'Message',
  'sign.hash': 'Hash',
  'sign.show_full': 'Show full message',
  'sign.show_less': 'Show less',
  'sign.sign': 'Sign',
  'sign.signing': 'Signing…',
  'sign.error': 'Couldn’t sign the message. Try again.',
  'sign.done_title': 'Message signed',
  'sign.done_body': '{{appName}} has the signature.',
  'sign.copy': 'Copy signature',
  'sign.copied': 'Copied',
  'sign.missing.title': 'Message not signed',
  'sign.missing.body':
    'There’s no signature to show. The message may not have been signed.',
  'cancelled.title': 'Request cancelled',
  'cancelled.body': 'Nothing was shared or signed.',

  // Developer license setup
  'license.title': 'Developer license',
  'license.subtitle': 'Setting up API access for {{appName}}',
  'license.step.mint': 'Mint developer license',
  'license.step.register': 'Register API key and redirect URI',
  'license.status.starting': 'Setting up your developer license…',
  'license.status.minting': 'Step 1 of 2: minting your developer license…',
  'license.status.registering': 'Step 2 of 2: registering the API key and redirect URI…',
  'license.status.generating': 'Generating your API key…',
  'license.status.done': 'Done',
  'license.existing.subtitle': 'You already have a developer license',
  'license.existing.body':
    '{{host}} is asking for API access. Your account already has a developer license ({{clientId}}). Do you have an API key for it?',
  'license.existing.redirect': 'Either way, {{uri}} is added as a redirect address.',
  'license.confirm.subtitle': '{{host}} is asking for API access',
  'license.confirm.key':
    'If you continue, a developer license is created in your account and {{host}} gets an API key for it.',
  'license.confirm.new_key':
    'If you continue, {{host}} gets a new API key for your license {{license}}.',
  'license.confirm.redirect': '{{uri}} is also added as a redirect address.',
  'license.confirm.warning':
    'An API key lets {{host}} act as this license, including reading what people share with it. Continue only if you trust {{host}}.',
  'license.not_owner': 'This developer license isn’t in your account.',
  'license.no_redirect_uri': 'The app didn’t say where to send the API key.',
  'license.existing.has_key': 'Yes, I have my API key',
  'license.existing.new_key': 'No, generate a new API key',
  'license.error': 'Couldn’t finish setting up the developer license.',

  // Adding a vehicle
  'add.title': 'Add a vehicle',
  'add.tesla': 'Connect a Tesla',
  'add.tesla_body': 'Sign in with your Tesla account. No adapter needed.',
  'add.other': 'Another vehicle',
  'add.tabs_label': 'Find the vehicle by',
  'add.tab.make_model': 'Make, model, year',
  'add.tab.vin': 'VIN',
  'add.country': 'Country where the vehicle is',
  'add.vin': 'VIN (vehicle identification number)',
  'add.vin_placeholder': '1N6AD0EVXCC459517',
  'add.check': 'Check compatibility',
  'compat.checking': 'Checking compatibility…',
  'compat.supported': 'Your {{vehicle}} is supported',
  'compat.unsupported_generic': 'This vehicle isn’t supported',
  'compat.supported_body': 'Connect it next, then share it with {{appName}}.',
  'compat.unsupported_body': 'DIMO can’t connect this vehicle yet. Try another one.',
  'compat.add': 'Add this vehicle',
  'compat.try_another': 'Try another vehicle',
  'device.title': 'Connect your {{vehicle}}',
  'device.body':
    'This vehicle needs a DIMO adapter to connect to {{appName}}. Adapters are set up in the DIMO mobile app.',
  'device.image_alt': 'DIMO adapter',
  'device.open_app': 'Open the DIMO app',
  'device.shop': 'Shop adapters',
  'device.later': 'Later',

  // Connecting a Tesla
  'tesla.sign_in.title': 'Connect your Tesla',
  'tesla.sign_in.body':
    'Sign in to Tesla and let DIMO read your car’s data. You choose what {{appName}} gets once it’s connected.',
  'tesla.sign_in.asks': 'Tesla will ask you to allow',
  'tesla.perm.info': 'Vehicle information',
  'tesla.perm.location': 'Vehicle location',
  'tesla.perm.profile': 'Profile',
  'tesla.perm.commands': 'Vehicle commands',
  'tesla.perm.charging': 'Charging management',
  'tesla.required': 'Required',
  'tesla.recommended': 'Recommended',
  'tesla.perm.optional_note':
    'You can leave out the recommended ones. Vehicle commands and charging management let DIMO, and apps you share control with, do things like unlock your car or start charging.',
  'tesla.authorize.cta': 'Continue to Tesla',
  'tesla.price':
    'A Tesla’s data needs a DIMO plan: {{price}} a month per car, after {{days}} free days for a car new to DIMO. You start it once your car is connected. You don’t need one if you live in Chile or Japan.',
  'tesla.price_unknown':
    'A Tesla’s data needs a DIMO plan. You see the price before you pay.',
  'tesla.notice.refused': 'You didn’t finish signing in to Tesla. Nothing has changed.',
  'tesla.notice.missing_scopes':
    'DIMO needs your vehicle’s information and location. Allow both on Tesla’s page.',
  'tesla.notice.code_used':
    'That Tesla sign-in was already used or ran out. Sign in to Tesla once more.',
  'tesla.notice.login_again':
    'Your Tesla sign-in ran out. Sign in again to go on from here.',
  'tesla.notice.other_account':
    'Your {{vehicle}} isn’t on that Tesla account. Sign in with the account it’s on.',
  'tesla.cars.title': 'Choose your Tesla',
  'tesla.cars.body': 'Connect one now. You can add the others afterwards.',
  'tesla.cars.vin': 'VIN ending in {{end}}',
  'tesla.cars.new': 'Ready to connect',
  'tesla.cars.disconnected': 'Disconnected',
  'tesla.cars.connected': 'Already connected',
  'tesla.cars.elsewhere': 'On another DIMO account. You can still connect it.',
  'tesla.cars.connect': 'Connect this car',
  'tesla.cars.hint': 'Choose a car to connect.',
  'tesla.cars.none.title': 'No cars on this Tesla account',
  'tesla.cars.none.body': 'Sign in with the Tesla account your car is on.',
  'tesla.other_account': 'Use another Tesla account',
  'tesla.to_vehicles': 'Back to your vehicles',
  'tesla.go_on': 'Continue without its data',
  'tesla.key.title': 'Add DIMO’s virtual key',
  'tesla.key.body':
    'Your car only sends data to an app whose virtual key you’ve added. Add it in the Tesla app, then come back here. You can remove it in the Tesla app anytime.',
  'tesla.key.cta': 'Open the Tesla app',
  'tesla.key.phone':
    'No Tesla app on this device? On your phone, open: <url>{{url}}</url>',
  'tesla.toggle.title': 'Let your car send data',
  'tesla.toggle.body':
    'On your car’s screen, open Safety and turn on “Allow Third-Party App Data Streaming”. Then check again.',
  'tesla.firmware.title': 'Update your car’s software',
  'tesla.firmware.body':
    'Your car needs software version 2025.20 or later to send data. Look under Controls > Software on your car’s screen, install the update, then check again.',
  'tesla.check_again': 'Check again',
  'tesla.unchanged': 'Your car doesn’t show it yet. It can take a minute.',
  'tesla.later': 'Do this later',
  'tesla.later_note':
    'If you do this later, your car is still connected to DIMO now, but it sends no data until you finish, so {{appName}} gets none. You can finish in the DIMO app, or by choosing the car here again.',
  'tesla.plan.title': 'Start your DIMO plan',
  'tesla.plan.body':
    'Your {{vehicle}} is connected, but it sends no data without a plan. If you skip this, {{appName}} gets no data from it.',
  'tesla.plan.trial_one': 'Free for {{count}} day, then {{price}} a month for this car',
  'tesla.plan.trial_other':
    'Free for {{count}} days, then {{price}} a month for this car',
  'tesla.plan.no_trial': '{{price}} a month for this car',
  'tesla.plan.not_needed': 'You don’t need a plan where you live.',
  'tesla.plan.country': 'Where do you live?',
  'tesla.plan.country_hint':
    'Choose your country to continue. In some countries you don’t need a plan.',
  'tesla.plan.stripe_trial_one':
    'Stripe’s secure page asks for a card. You pay nothing today. After {{count}} day it charges {{price}} a month, plus any tax, until you cancel.',
  'tesla.plan.stripe_trial_other':
    'Stripe’s secure page asks for a card. You pay nothing today. After {{count}} days it charges {{price}} a month, plus any tax, until you cancel.',
  'tesla.plan.stripe_pay':
    'You pay on Stripe’s secure page today, then every month until you cancel. Any tax is added there.',
  'tesla.plan.cancel': 'Cancel anytime at account.dimo.org.',
  'tesla.plan.running':
    'You’ve already set up its plan, so you won’t pay again. If you stop here, the plan goes on until you cancel it.',
  'tesla.plan.start_trial': 'Start free trial',
  'tesla.plan.pay': 'Continue to payment',
  'tesla.plan.not_now': 'Not now',
  'tesla.plan.cancelled': 'The plan wasn’t started',
  'tesla.plan.not_charged': 'You haven’t been charged.',
  'tesla.unconfirmed.title': 'Your plan isn’t confirmed yet',
  'tesla.unconfirmed.body':
    'You finished the payment page, but the confirmation hasn’t arrived. Check again in a minute. You won’t be charged twice.',
  'tesla.working.cars': 'Getting your cars from Tesla…',
  'tesla.working.checking': 'Checking your car…',
  'tesla.working.creating': 'Connecting your car…',
  'tesla.working.finishing': 'Almost done…',
  'tesla.working.plan': 'Checking your plan…',
  'tesla.working.confirming': 'Confirming your plan…',
  'tesla.working.starting': 'Starting your car’s data…',
  'tesla.working.keep_open': 'This can take a few minutes. Keep this window open.',
  'tesla.failed.connect_title': 'Couldn’t connect your Tesla',
  'tesla.failed.data_title': 'Couldn’t start your car’s data',
  'tesla.failed.slow_title': 'Still connecting your Tesla',
  'tesla.failed.still_connected':
    'Your {{vehicle}} is still connected. Only its data is missing.',
  'tesla.failed.network':
    'DIMO didn’t answer. Check your connection and try again. If your connection is fine, try in a few minutes.',
  'tesla.failed.tesla_down':
    'Tesla isn’t answering right now. Try again in a few minutes.',
  'tesla.failed.unsupported': 'DIMO can’t read any car on this Tesla account yet.',
  'tesla.failed.not_connectable':
    'This car can’t be connected right now. Try again in a few minutes.',
  'tesla.failed.too_many_apps':
    'Too many apps already get data from this car. Remove one in your Tesla account, then try again.',
  'tesla.failed.mint_failed':
    'Your car wasn’t connected. You weren’t charged, and it’s safe to try again.',
  'tesla.failed.mint_slow':
    'It’s taking longer than usual and may still finish. Check again to see where it stands.',
  'tesla.failed.confirm': 'We need you to confirm it’s you. Try again.',
  'tesla.failed.unknown': 'Something went wrong on our side. Try again in a few minutes.',
  'tesla.connected.title': 'Your {{vehicle}} is connected',
  'tesla.connected.data': 'Its data can take a few minutes to arrive.',
  'tesla.connected.no_data':
    'It sends no data yet, so {{appName}} gets none until you finish setting it up, in the DIMO app or by adding it here again.',

  // Connecting a Tesla

  'app.powered_by': 'Powered by DIMO',

  // The sharing contract, as summarized before signing. Display only: the
  // signed document is produced by the transactions SDK.
  'contract.intro':
    'This contract gives permission for specific data access and control functions on the DIMO platform.',
  'contract.agreeing': 'Here’s what you’re agreeing to:',
  'contract.summary': 'Contract Summary:',
  'contract.grantor': '- Grantor: {{email}} (the entity giving permission).',
  'contract.grantee': '- Grantee: {{appName}} (the entity receiving permission).',
  'contract.permissions': 'Permissions Granted: {{permissions}}',
  'contract.files': 'Files Requested: {{files}}',
  'contract.files_none': 'NONE',
  'contract.effective': 'Effective Date: {{date}}',
  'contract.expiration': 'Expiration Date: {{date}}.',
  'contract.details': 'Details:',
  'contract.details_access':
    '- This grant provides the grantee with access to specific vehicle data and control functions as specified above.',
  'contract.details_template':
    '- Created by DIMO Platform, version 1.0 of this contract template.',
  'contract.outro':
    'By signing, both parties agree to these terms and the specified access scope.',
  'contract.attachment': 'Policy attachment',
  'contract.courtesy': 'This is a courtesy translation of the English text.',
  'contract.original_note': 'This is the English original.',
  'contract.view_original': 'View in English',
  'contract.view_translation': 'View translation',
  'contract.permission.GetNonLocationHistory':
    'NONLOCATION_TELEMETRY: non-location vehicle data such as fuel levels and odometer.',
  'contract.permission.ExecuteCommands':
    'COMMANDS: ability to send commands to the vehicle such as lock and unlock.',
  'contract.permission.GetCurrentLocation':
    'CURRENT_LOCATION: access to the vehicle current location.',
  'contract.permission.GetLocationHistory':
    'ALLTIME_LOCATION: access to the vehicle full location history.',
  'contract.permission.GetVINCredential':
    'CREDENTIALS: access to any stored credentials and attestations such as insurance and service records.',
  'contract.permission.GetLiveData': 'STREAMS: access to real-time data streams.',
  'contract.permission.GetRawData': 'RAW_DATA: access to raw payload data.',
  'contract.permission.GetApproximateLocation':
    'APPROXIMATE_LOCATION: access to approximate vehicle location.',

  // Connected apps (entryState=CONNECTED_APPS)
  'apps.title': 'Connected apps',
  'apps.subtitle':
    'Apps that can use your DIMO data, and apps signed in on this browser.',
  'apps.section_data': 'Can access your data',
  'apps.section_browser': 'Signed in on this browser',
  'apps.vehicles_one': '{{count}} vehicle',
  'apps.vehicles_other': '{{count}} vehicles',
  'apps.documents': 'Your documents',
  'apps.until': 'Until {{date}}',
  'apps.stop': 'Stop sharing',
  'apps.stopping': 'Stopping…',
  'apps.keep': 'Keep sharing',
  'apps.stop_title': 'Stop sharing with {{appName}}?',
  'apps.stop_body':
    '{{appName}} loses access from now on. It keeps any data it already has.',
  'apps.sign_out_here': 'Sign out here',
  'apps.sign_out_note':
    'Signs {{appName}} out of DIMO login on this browser. The app itself may stay signed in until its session ends.',
  'apps.unknown_app': 'Account {{address}}',
  'apps.empty': 'No apps can access your data.',
  'apps.embedded': 'Open this page in its own window.',
  'apps.error.load': 'Couldn’t load your apps. Try again.',
  'apps.error.stop':
    'Couldn’t stop sharing with {{appName}}. Check the list and try again.',
  'apps.stop_waiting': 'Stopping… this can take a minute.',
  'apps.stop_slow': 'This is taking longer than usual. Check again in a few minutes.',
  'apps.check_again': 'Check again',

  // A step that signs, embedded (frameGuard)
  'frame.own_window.title': 'Continue in a new window',
  'frame.own_window.message':
    'For your security, this step doesn’t run inside another site. Open it in a new window to go on.',
  'frame.own_window.message_app':
    'For your security, this step doesn’t run inside another site. Go back to the app and open it in a new window.',
  'frame.own_window.open': 'Open in a new window',
} as const;

export default en;
