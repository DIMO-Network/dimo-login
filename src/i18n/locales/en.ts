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
  'otp.use_passkey': 'Use a passkey instead',
  'phone.title': 'Add a phone number',
  'phone.why': 'Sign in with a code by text message.',
  'phone.number_label': 'Phone number',
  'phone.number_hint': 'Include your country code, like +1 555 123 4567.',
  'phone.send': 'Text me a code',
  'phone.code_sent': 'We texted a 6-digit code to {{phone}}.',
  'phone.verify': 'Verify',
  'phone.change_number': 'Use another number',
  'phone.saved':
    'Your phone number is saved. You can sign in with a code by text message.',
  'phone.continue': 'Continue',
  'phone.not_now': 'Not now',
  'phone.error': 'Couldn’t add your phone number. Try again.',
  'phone.error_code': 'That code didn’t work. Check it and try again.',
  'phone.error_number': 'We couldn’t text this number. Check it and try again.',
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
  'cars.ability.summary': 'Summary of its history',
  'cars.ability.relay': 'Sending its data to a node',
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
  'cars.moved': 'Moved to another account of yours',
  'cars.incoming': 'On its way to you',
  'cars.sold': 'Sold',
  // Sending a car's data to a node (/connect-node)
  'connect_node.off.title': 'Not available yet',
  'connect_node.off.body': 'You can’t send your car’s data to a node here yet.',
  'connect_node.consent':
    'Send your car’s data to <b>{{host}}</b>. The company that runs it will receive your car’s location, trips and readings from now on, and can keep them. DIMO keeps sending until you stop it. Stop any time under Connected nodes.',
  'connect_node.public':
    '<b>This is public.</b> DIMO’s directory will show that this car uses {{host}}, and keeps that in its history after you stop.',
  'connect_node.choose': 'Choose a car',
  'connect_node.none': 'There are no cars in this account.',
  'connect_node.sending_here': 'Sends its data here already',
  'connect_node.sends_to': 'Sends its data to {{host}}',
  'connect_node.moves': 'This car stops sending its data to {{host}}.',
  'connect_node.action': 'Start sending',
  'connect_node.connecting': 'Connecting…',
  'connect_node.keep_open': 'Keep this window open. This can take a minute.',
  'connect_node.done.title': 'Connected',
  'connect_node.done.body':
    '{{vehicle}} sends its data to {{host}} from now on. Stop any time under Connected nodes.',
  'connect_node.another': 'Connect another car',
  'connect_node.link.title': 'This link isn’t valid',
  'connect_node.link.body':
    'It may have been replaced. Ask the company that gave it to you for a new one.',
  'connect_node.load_error': 'Couldn’t load your cars and nodes',
  'connect_node.signed_out': 'Your sign-in has ended',
  'connect_node.sign_in_again': 'Sign in again',
  'connect_node.error.sign_in_again':
    'DIMO’s relay wants a sign-in from the last hour before it connects a car. Sign in again; your choice is kept.',
  'connect_node.signed_in_again':
    'You’re signed in again. Look at this once more, then press “Start sending”.',
  'connect_node.error.title': 'Couldn’t connect the car',
  'connect_node.error.bad_link':
    'The link was replaced. Ask the company that gave it to you for a new one.',
  'connect_node.error.not_owner': 'This car belongs to another account now.',
  'connect_node.error.node_full': 'This node can’t take more cars right now.',
  'connect_node.error.account': 'This doesn’t work with your account yet.',
  'connect_node.error.unconfirmed.title': 'The last step isn’t confirmed',
  'connect_node.error.unconfirmed.body':
    'Try again to finish it, or stop it under Connected nodes.',
  'connect_node.done.soon':
    '{{vehicle}} is connected to {{host}}. DIMO starts sending within a minute. Stop any time under Connected nodes.',
  'connect_node.now.sending': 'The car sends its data to {{host}}.',
  'connect_node.now.not_sending': 'Nothing is sent.',
  'connect_node.now.public': 'The car’s public record names {{host}}.',
  'connect_node.now.not_public': 'The car’s public record names no node.',
  'connect_node.unchecked.sending':
    'We couldn’t check whether the car sends its data. Look under Connected nodes before you try again.',
  'connect_node.unchecked.public': 'We couldn’t check the car’s public record.',
  'connect_node.error.too_often':
    'That was too many changes in a short time. Wait a minute, then try again.',
  'connect_node.error.no_grant':
    'DIMO’s relay can’t see your permission yet. Try again in a few minutes.',
  'connect_node.error.relay_unavailable':
    'DIMO’s relay can’t check this right now. Try again in a minute.',
  'connect_node.error.changed':
    'The car’s connection has changed since this page was opened. Look at it again, then try again.',
  'connect_node.error.stopped':
    'It was stopped in the meantime, in another tab or on another device.',
  'connect_node.error.other_account':
    'This car is already connected from another account or tool of yours. Stop it there, or remove it under Connected nodes.',
  'connect_node.error.busy':
    'Another tab is connecting or stopping this car. Finish there or close it, then try again.',
  'connect_node.error.unsupported':
    'This browser is too old to connect a car safely. Update it, or use another one.',
  'connected_nodes.title': 'Connected nodes',
  'connected_nodes.intro': 'Where your cars send their data, and where you stop it.',
  'connected_nodes.empty': 'None of your cars sends its data to a node.',
  'connected_nodes.sending': 'Sending',
  'connected_nodes.starting': 'Starting',
  'connected_nodes.soon': 'Connected. DIMO starts sending within a minute.',
  'connected_nodes.not_sending': 'Not sending',
  'connected_nodes.last_sent': 'Last sent {{date}}',
  'connected_nodes.never_sent': 'Nothing sent yet',
  'connected_nodes.unfinished': 'Connecting wasn’t finished. Nothing is sent.',
  'connected_nodes.elsewhere':
    'Nothing is sent. The car’s public record names {{host}} instead.',
  'connected_nodes.owner_changed': 'The car has a new owner.',
  'connected_nodes.no_grant': 'DIMO no longer has your permission to send.',
  'connected_nodes.node_gone': 'The node is gone.',
  'connected_nodes.vehicle_deleted': 'The car was deleted.',
  'connected_nodes.still_public':
    'Nothing is sent. The car’s public record still names {{host}}.',
  'connected_nodes.something_left':
    'Nothing is sent, and the car’s public record names no node. Your permission for DIMO to send may still be there.',
  'connected_nodes.unknown_node': 'a node that’s gone',
  'connected_nodes.stop': 'Stop sending',
  'connected_nodes.stop_label': 'Stop sending the data of {{vehicle}}',
  'connected_nodes.remove': 'Remove',
  'connected_nodes.remove_label': 'Remove what’s left for {{vehicle}}',
  'connected_nodes.confirm.title': 'Stop sending the data of {{vehicle}}?',
  'connected_nodes.confirm.body':
    'New data stops within a minute. Data already sent stays with {{host}} until you choose “{{action}}” on this page. Deleting the car in the DIMO app doesn’t erase it there.',
  'connected_nodes.confirm.keep': 'Keep sending',
  'connected_nodes.stopped.title': 'Sending stopped',
  'connected_nodes.stopped.body': '{{host}} gets no new data from {{vehicle}}.',
  'connected_nodes.left.title': 'Sending stopped, but something is left',
  'connected_nodes.left.body': 'These couldn’t be removed for {{vehicle}}. Try again.',
  'connected_nodes.left.link': 'DIMO’s record of the connection',
  'connected_nodes.left.address': 'The car’s public record, which names {{host}}',
  'connected_nodes.left.grant': 'Your permission for DIMO to send',
  'connected_nodes.failed.title': 'Couldn’t stop sending',
  'connected_nodes.failed.body':
    'The data of {{vehicle}} still goes to {{host}}. Check your connection and try again.',
  'connected_nodes.removing': 'Removing what’s left…',
  'connected_nodes.unchecked.title': 'We couldn’t check whether sending stopped',
  'connected_nodes.unchecked.body': 'DIMO’s relay didn’t answer. Try again in a minute.',
  'connected_nodes.unchecked.records':
    'We couldn’t check the public records of all your cars. Open this page again later.',
  'connected_nodes.sent_before': '{{host}} may still have what it received.',
  'connected_nodes.find': 'Look for cars connected in another browser',
  'connected_nodes.find.none': 'No other car of yours has sent data to a node.',
  // Erasing what nodes received from a car (Connected nodes)
  'erase_sent.action': 'Erase sent data',
  'erase_sent.title': 'Erase the sent data of {{vehicle}}',
  'erase_sent.goes':
    'Every node this car sent to through DIMO erases what it received, within days. From now on nobody can read it there, you included. Apps you let read it there lose that access, and sending stops.',
  'erase_sent.stays':
    'The car and its data stay in the DIMO app. What DIMO itself has of this car, there and in its APIs, isn’t touched, and apps you shared it with there keep their access. What somebody already copied from a node isn’t erased, and DIMO’s directory keeps showing which nodes the car used.',
  'erase_sent.note':
    'This can’t be undone. If you connect the car again later, it starts empty.',
  'erase_sent.confirm.title': 'Erase the sent data of {{vehicle}}?',
  'erase_sent.confirm.body':
    'Every node this car sent to erases what it received. The car and the data that DIMO itself has of it stay in the DIMO app. This can’t be undone.',
  'erase_sent.confirm.keep': 'Keep the data',
  'erase_sent.erasing': 'Erasing…',
  'erase_sent.done.title': 'The sent data is being erased',
  'erase_sent.done.body':
    'Nobody can read what nodes received from this car any more, and they erase it within days. The car and the data that DIMO itself has of it stay in the DIMO app, and apps you shared it with there keep their access. If you connect it again, it starts empty.',
  'erase_sent.already.title': 'Already erased',
  'erase_sent.already.body':
    'Nobody can read what nodes received from this car any more.',
  'erase_sent.already.kept':
    'It was deleted before, or just now in another tab. If its history was kept then, that can’t be changed any more.',
  'erase_sent.ended.title': 'This can’t be erased here',
  'erase_sent.ended.body':
    'The car is connected from another account or tool, or it was sold. Nothing was erased.',
  'erase_sent.incomplete.title': 'Erasing isn’t confirmed yet',
  'erase_sent.incomplete.body':
    'It was sent but not confirmed, so the data may already be going. Try again to finish it.',
  'erase_sent.stale.body': 'This request didn’t apply. Start again to check the car.',
  'erase_sent.clock.body':
    'Nothing was erased. Try again. If this keeps happening, check that your device’s date and time are set automatically.',
  'erase_sent.error.title': 'Couldn’t erase the data',
  'erase_sent.error.body': 'Nothing was erased. Check your connection and try again.',
  'erase_sent.cancelled': 'Cancelled. Nothing was erased.',
  // Deleting a car on the org host
  'car_delete.action': 'Delete vehicle',
  'car_delete.title': 'Delete {{vehicle}}',
  'car_delete.choose': 'Choose what happens to its data.',
  'car_delete.soft.title': 'Keep history for apps I shared with',
  'car_delete.soft.body':
    'Apps you shared this vehicle with keep its data up to the deletion. Their live access stops.',
  'car_delete.hard.title': 'Delete everything',
  'car_delete.hard.body':
    'Every app, and you, lose all access to this vehicle’s data from your ownership, and the stored data is erased. If the vehicle is also in the DIMO app, the data DIMO has of it there isn’t touched, and apps you shared it with there keep their access.',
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
    'No one can reach its data from your ownership, and the stored data will be erased. If the vehicle is also in the DIMO app, the data DIMO has of it there isn’t touched, and apps you shared it with there keep their access.',
  'car_delete.done_action': 'Done',
  'car_delete.already.title': 'This vehicle was already deleted',
  'car_delete.already.soft':
    'It was deleted with its history kept for apps you shared it with.',
  'car_delete.already.hard':
    'Everything from your ownership was deleted. If the vehicle is also in the DIMO app, the data DIMO has of it there isn’t touched, and apps you shared it with there keep their access.',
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
  'add.tabs_label': 'Find the vehicle by',
  'add.tab.make_model': 'Make, model, year',
  'add.tab.vin': 'VIN',
  'add.make_model': 'Make and model',
  'add.make_model_placeholder': 'Ford Bronco',
  'add.year': 'Model year',
  'add.country': 'Country where the vehicle is',
  'add.vin': 'VIN (vehicle identification number)',
  'add.vin_placeholder': '1N6AD0EVXCC459517',
  'add.check': 'Check compatibility',
  'compat.checking': 'Checking compatibility…',
  'compat.supported': 'Your {{vehicle}} is supported',
  'compat.unsupported': 'Your {{vehicle}} isn’t supported',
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
  'mint.creating': 'Creating your vehicle…',
  'mint.failed.title': 'Couldn’t add your vehicle',
  'mint.failed.body': 'Try again from your vehicle list, or add it in the DIMO app.',
  'mint.failed.cta': 'Back to your vehicles',

  // Connecting a Tesla
  'tesla.authorize.title': 'Authorize your Tesla account',
  'tesla.needs_access':
    '{{appName}} needs access to your Tesla’s data to provide its service.',
  'tesla.perm.info': 'Vehicle information',
  'tesla.perm.location': 'Vehicle location',
  'tesla.perm.profile': 'Profile',
  'tesla.perm.commands': 'Vehicle commands',
  'tesla.perm.charging': 'Charging management',
  'tesla.required': 'Required',
  'tesla.recommended': 'Recommended',
  'tesla.authorize.cta': 'Continue to Tesla',
  'tesla.key.title': 'Add the virtual key',
  'tesla.key.body':
    'The virtual key encrypts data end to end, sends updates more often and lets you send commands from your phone.',
  'tesla.key.remove':
    'You can remove it anytime in the Tesla app. <learn>Learn more</learn>',
  'tesla.key.vin': 'VIN {{vin}}',
  'tesla.key.cta': 'Set up the virtual key',
  'tesla.waiting.title': 'Waiting for the virtual key',
  'tesla.waiting.body': 'Finish adding the key in the Tesla app, then come back here.',
  'tesla.waiting.cta': 'I’ve added the virtual key',
  'tesla.done.title': 'Setup complete',
  'tesla.done.body':
    'Your Tesla is connected. {{appName}} can now use its data and commands.',
  'tesla.done.cta': 'Done',
  'tesla.checking': 'Checking Tesla permissions…',
  'tesla.finalizing': 'Finishing setup…',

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
