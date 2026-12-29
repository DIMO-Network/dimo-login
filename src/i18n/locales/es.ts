import type { PluralLocaleResources } from '../types';

/**
 * Spanish copy: neutral and Latin American-leaning, using tú, with the terms
 * DIMO Driver's Spanish uses (clave de acceso, correo electrónico, compartir,
 * dejar de compartir, historial de ubicaciones). App names, brand names,
 * vehicle names and email addresses stay as they are. Spanish has `_one` and
 * `_other` plurals, plus `_many` for round millions ("1.000.000 de vehículos").
 */
const es: PluralLocaleResources = {
  // App shell
  'app.document_title': 'Iniciar sesión con DIMO',
  'app.document_title_brand': 'Iniciar sesión con {{name}}',
  'app.logo_alt': 'Logotipo de {{name}}',
  'app.language': 'Idioma',

  // Shared actions and words
  'common.back': 'Atrás',
  'common.cancel': 'Cancelar',
  'common.continue': 'Continuar',
  'common.close': 'Cerrar',
  'common.clear': 'Borrar',
  'common.try_again': 'Intentar de nuevo',
  'common.log_out': 'Cerrar sesión',
  'common.back_to_app': 'Volver a {{appName}}',
  'common.select_placeholder': 'Seleccionar',
  'common.search_placeholder': 'Escribe para buscar…',
  'common.app_developer_fallback': 'el desarrollador de la app',
  'common.error_detail': 'Detalles: {{detail}}',

  // Loading
  'loading.waiting_for_credentials': 'Preparando todo…',
  'loading.still_working': 'Seguimos trabajando…',
  'loading.almost_there': 'Un momento, ya casi terminamos',

  // Sign-in titles
  'signin.title_brand': 'Iniciar sesión con {{brandName}}',
  'signin.title_default': 'Iniciar sesión con DIMO',
  'signin.title_alt': 'Iniciar sesión en {{appName}} con DIMO',

  // Email
  'email.invalid': 'Ingresa un correo electrónico válido',

  // Legal notice
  'legal.notice_brand':
    'Al continuar, aceptas la <privacy>Política de privacidad</privacy> y los <terms>Términos del servicio</terms> de {{brandName}}',
  'legal.notice':
    'Al continuar, aceptas nuestra <privacy>Política de privacidad</privacy> y nuestros <terms>Términos del servicio</terms>',

  // Configuration errors shown before any flow starts
  'error.missing_client_id.title': 'Falta el ID de cliente',
  'error.missing_client_id.message':
    'La app no envió un ID de cliente. Comunícate con el desarrollador de la app.',
  'error.missing_redirect_uri.title': 'Falta la URI de redirección',
  'error.missing_redirect_uri.message':
    'La app no envió una URI de redirección. Pide a {{appName}} que configure una URI de redirección válida.',
  'error.untrusted_return.title': 'Este inicio de sesión no se puede completar aquí',
  'error.untrusted_return.message':
    'No se inició en esta ventana. Vuelve a la app e inicia sesión desde allí.',
  'error.untrusted_caller.title': 'Esta página no puede abrir este inicio de sesión',
  'error.untrusted_caller.message':
    'Solo el sitio de {{appName}} puede abrirlo. Ve a {{appName}} y empieza desde allí.',
  'error.invalid_credentials.title': 'Esta app no está configurada correctamente',
  'error.invalid_credentials.message':
    'No se pudieron verificar sus credenciales de DIMO, así que no puedes iniciar sesión ni compartir desde aquí. Comunícate con el equipo de soporte de la app.',
  'error.credentials_unavailable.title': 'No pudimos verificar esta app',
  'error.credentials_unavailable.message':
    'DIMO no respondió cuando intentamos verificarla. Revisa tu conexión y vuelve a empezar desde la app.',
  'error.app_profile_missing.message':
    'No ha publicado su nombre ni sus URI de redirección en DIMO, así que no puedes iniciar sesión ni compartir desde aquí. Comunícate con el equipo de soporte de la app.',
  'error.app_profile_invalid.message':
    'El nombre o las URI de redirección que publicó en DIMO no son válidos, así que no puedes iniciar sesión ni compartir desde aquí. Comunícate con el equipo de soporte de la app.',
  'error.redirect_unpublished.message':
    'Pidió enviarte de vuelta a una dirección que no ha publicado en DIMO, así que no puedes iniciar sesión ni compartir desde aquí. Comunícate con el equipo de soporte de la app.',
  'error.jkt_invalid.message':
    'No envió una clave válida para este inicio de sesión, así que no puedes iniciar sesión desde aquí. Comunícate con el equipo de soporte de la app.',
  'error.missing_transaction_data.title': 'Faltan los datos de la transacción',
  'error.missing_transaction_data.message':
    'La app no envió una transacción para firmar. Revisa la configuración y vuelve a cargar la página.',
  'error.missing_message_data.title': 'Faltan los datos del mensaje',
  'error.missing_message_data.message':
    'La app no envió un mensaje para firmar. Revisa la configuración y vuelve a cargar la página.',
  'error.invalid_message.title': 'Mensaje no válido',
  'error.invalid_message.message':
    'El mensaje para firmar debe ser un texto que no esté vacío.',
  'error.invalid_hash.title': 'Hash no válido',
  'error.invalid_hash.message':
    'Un mensaje hexadecimal debe ser un hash de 32 bytes con el prefijo 0x.',
  'error.reserved_message.title': 'Este mensaje no se puede firmar aquí',
  'error.reserved_message.message':
    'Es un inicio de sesión o un acuerdo para compartir de DIMO, que solo DIMO te pide firmar. {{appName}} no puede pedirlo.',
  'error.missing_permissions.title': 'Faltan los permisos',
  'error.missing_permissions.message': 'La app no indicó qué permisos necesita.',
  'error.invalid_permissions_format.title': 'Formato de permisos no válido',
  'error.invalid_permissions_format.message':
    'Los permisos deben ser una cadena de 0 y 1 de {{max}} caracteres como máximo.',
  'error.screen_load.title': 'Esta pantalla no se cargó',
  'error.screen_load.message': 'Revisa tu conexión y vuelve a empezar desde la app.',

  // Why a shared vehicle's current terms couldn't be carried into an update
  'grant_unreadable.retry':
    'No se pudieron leer las condiciones actuales con las que compartes {{vehicle}}. Inténtalo de nuevo.',
  'grant_unreadable.unknown_permissions':
    'No se pudieron leer las condiciones actuales con las que compartes {{vehicle}}. Usan permisos que esta versión de DIMO no puede conservar.',
  'grant_unreadable.unverified_storage':
    'No se pudieron leer las condiciones actuales con las que compartes {{vehicle}}. Están guardadas en un lugar que DIMO no puede verificar.',
  'grant_unreadable.other_app':
    'No se pudieron leer las condiciones actuales con las que compartes {{vehicle}}. No corresponden a esta app.',
  'vehicle.fallback_name': 'vehículo {{tokenId}}',

  // Permissions, as people see them. Keys follow the SDK's Permission enum.
  'permission.GetNonLocationHistory.label': 'Datos del vehículo',
  'permission.GetNonLocationHistory.description':
    'Odómetro, combustible, batería y otras lecturas. Sin ubicación.',
  'permission.ExecuteCommands.label': 'Bloquear y desbloquear',
  'permission.ExecuteCommands.description':
    'Bloquea y desbloquea tu vehículo a distancia.',
  'permission.ExecuteCommands.caution': 'Puede controlar tu vehículo',
  'permission.GetCurrentLocation.label': 'Ubicación actual',
  'permission.GetCurrentLocation.description': 'Dónde está tu vehículo en este momento.',
  'permission.GetLocationHistory.label': 'Historial de ubicaciones',
  'permission.GetLocationHistory.description':
    'Dónde ha estado tu vehículo, incluidos los viajes anteriores.',
  'permission.GetVINCredential.label': 'Credenciales',
  'permission.GetVINCredential.description':
    'Registros verificados de tu vehículo, como su VIN.',
  'permission.GetLiveData.label': 'Datos en vivo',
  'permission.GetLiveData.description': 'Lecturas de tu vehículo en tiempo real.',
  'permission.GetRawData.label': 'Datos sin procesar',
  'permission.GetRawData.description': 'Los datos tal como los envía tu vehículo.',
  'permission.GetApproximateLocation.label': 'Ubicación aproximada',
  'permission.GetApproximateLocation.description':
    'La zona donde está tu vehículo, no su ubicación exacta.',
  'permission.unknown.label': 'Permiso {{id}}',

  // Documents (cloudEvent agreements)
  'document.vehicle': 'Documentos del vehículo',
  'document.vehicle.description':
    'Registro, seguro y otros documentos de los vehículos que compartes.',
  'document.driver': 'Documentos de conductor',
  'document.driver.description':
    'Tu licencia de conducir y otros documentos que agregaste a DIMO.',
  'document.raw_vehicle': 'Archivos originales de los documentos del vehículo',
  'document.raw_vehicle.description':
    'Las fotos y los PDF que subiste para los documentos del vehículo.',
  'document.raw_driver': 'Archivos originales de los documentos de conductor',
  'document.raw_driver.description':
    'Las fotos y los PDF que subiste para los documentos de conductor.',
  'document.other': 'Otros archivos',

  // Sharing period
  'share_end.until': 'Hasta el {{date}}',
  'share_end.no_end': 'Sin fecha de vencimiento',

  // Signing in
  'signin.subtitle': 'para continuar en {{appName}}',
  'signin.choose_title': 'Elige una cuenta',
  'signin.remove_account': 'Quitar {{email}} de este dispositivo',
  'signin.back_to_accounts': 'Volver a las cuentas',
  'signin.email_label': 'Correo electrónico',
  'signin.email_placeholder': 'tu@example.com',
  'signin.continue': 'Continuar',
  'signin.continue_as': 'Continuar como {{email}}',
  'signin.other_account': 'Usar otra cuenta',
  'signin.or': 'o',
  'signin.google': 'Continuar con Google',
  'signin.apple': 'Continuar con Apple',
  'signin.passkey': 'Iniciar sesión con una clave de acceso',
  'signin.use_phone': 'Usar número de teléfono',
  'signin.use_email': 'Usar correo',
  'signin.signing_in': 'Iniciando sesión…',
  'signin.error.details':
    'No se pudieron obtener los datos de tu cuenta. Inténtalo de nuevo.',
  'signin.error.oauth':
    'No se pudo completar el inicio de sesión con Google o Apple. Inténtalo de nuevo.',
  'signin.error.storage':
    'Este navegador está bloqueando el almacenamiento del sitio, que este paso necesita. Permítelo e inténtalo de nuevo.',
  'signin.error.no_email':
    'Esa cuenta no compartió una dirección de correo electrónico con DIMO. Prueba otra forma de iniciar sesión.',
  'signin.error.passkey_unknown':
    'No encontramos una cuenta para esa clave de acceso. Escribe tu correo para iniciar sesión.',
  'signin.error.passkey':
    'No se pudo usar tu clave de acceso. Inténtalo de nuevo o escribe tu correo.',
  'signin.error.passkey_other_account':
    'Esa clave de acceso es de otra cuenta. Usa el código o una clave de acceso de {{email}}.',
  'signin.error.not_ready': 'Tu cuenta aún no está lista. Inténtalo de nuevo.',
  'signin.error.email_unverified':
    'El correo de esa cuenta no está verificado. Verifícalo con el proveedor o inicia sesión de otra forma.',

  // Passkeys and email codes
  'passkey.title': 'Confirma que eres tú',
  'passkey.body':
    'Usa la clave de acceso de {{email}}: tu huella digital, tu rostro o el PIN del dispositivo.',
  'passkey.waiting': 'Esperando tu clave de acceso…',
  'passkey.cta': 'Usar clave de acceso',
  'passkey.email_code': 'Enviarme un código por correo',
  'passkey.cancelled': 'La solicitud de la clave de acceso se cerró o caducó.',
  'passkey.error':
    'No se pudo iniciar sesión con tu clave de acceso. Inténtalo de nuevo o usa un código por correo.',
  'otp.title': 'Ingresa el código que te enviamos por correo',
  'otp.body':
    'Enviamos un código de 6 dígitos a {{email}}. Vence en 5 minutos; si no lo ves, revisa tu carpeta de spam.',
  'otp.title_sms': 'Ingresa el código que te enviamos por SMS',
  'otp.body_sms':
    'Enviamos un código de 6 dígitos por SMS al número de teléfono de tu cuenta.',
  'otp.text_instead': 'Envíame un código por SMS',
  'otp.email_instead': 'Envíame un código por correo',
  'otp.other_email': 'Usar otro correo',
  'otp.use_passkey': 'Usar una clave de acceso',
  'phone.title': 'Agrega un número de teléfono',
  'phone.why': 'Inicia sesión con un código por SMS cuando no tengas tu correo a mano.',
  'phone.number_label': 'Número de teléfono',
  'phone.send': 'Envíame un código por SMS',
  'phone.change_number': 'Usar otro número',
  'phone.not_now': 'Ahora no',
  'phone.error': 'No pudimos agregar tu número de teléfono. Inténtalo de nuevo.',
  'phone.us_ca_hint':
    'Por ahora, solo números de EE. UU. y Canadá. Pueden aplicarse tarifas de mensajes y datos.',
  'phone.error_incomplete': 'Ingresa un número de 10 dígitos de EE. UU. o Canadá.',
  'phone.error_country':
    'Aún no podemos enviar SMS a números de este país. Usa tu correo.',
  'phone.error_locked': 'Demasiados códigos para este número.',
  'phone.error_locked_next': 'Inténtalo de nuevo en {{time}} o usa tu correo.',
  'phone.error_off': 'No podemos enviar códigos por SMS en este momento.',
  'phone.error_off_next': 'Usa tu correo.',
  'phone.error_refused': 'No pudimos enviar un SMS a este número.',
  'phone.error_refused_next':
    'Los teléfonos fijos y algunos números de internet no reciben SMS. Usa tu correo.',
  'phone.add_later': 'Puedes agregar un número más tarde.',
  'phone.adding': 'Agregando tu número de teléfono…',
  'phone.email_title': '¿Cuál es tu correo?',
  'phone.email_body':
    '{{phone}} aún no está en una cuenta de DIMO. Ingresa tu correo para encontrar tu cuenta o crear una.',
  'phone.replace_title': '¿Reemplazar tu número de teléfono?',
  'phone.replace_body':
    'Tu cuenta ya tiene un número que termina en {{last2}}. Una cuenta puede tener un solo número.',
  'phone.replace_use': 'Usar {{phone}}',
  'phone.replace_keep': 'Conservar el número que termina en {{last2}}',
  'phone.move_title': 'Este número está en otra cuenta',
  'phone.move_body':
    '¿Mover {{phone}} a esta cuenta? La otra cuenta ya no podrá iniciar sesión con él ni recibir SMS en él. Le avisaremos a su dueño por correo.',
  'phone.move_yes': 'Moverlo aquí',
  'phone.moved_today_title': 'Este número ya se movió hoy',
  'phone.moved_today_body':
    '{{phone}} se puede mover una vez al día. Inténtalo de nuevo mañana o usa otro número. Tu sesión sigue iniciada.',
  'phone.added_title': 'Número de teléfono agregado',
  'phone.added_body': 'Ya puedes iniciar sesión con {{phone}}.',
  'phone.added_moved':
    'Quitamos este número de la otra cuenta y le avisamos a su dueño por correo.',
  'phone.expired_title': 'Confirma tu número otra vez',
  'phone.expired_body':
    'Iniciaste sesión, pero el código para {{phone}} venció. Te enviaremos uno nuevo por SMS.',
  'phone.unavailable_title': 'No pudimos agregar tu número',
  'phone.unavailable_body':
    'Iniciaste sesión, pero no pudimos agregar {{phone}} en este momento. Inténtalo de nuevo con un código nuevo o agrégalo más tarde.',
  'number.why':
    'Úsalo para iniciar sesión y, si aceptas, para recibir novedades sobre tus vehículos.',
  'number.why_none':
    'Inicia sesión con un código por mensaje de texto y recibe novedades sobre tus vehículos si quieres.',
  'number.none': 'No hay ningún número de teléfono en tu cuenta.',
  'number.open': 'Continuar para ver tu número',
  'number.again': 'Confirma que eres tú para continuar.',
  'number.confirmed': 'Confirmado el {{date}}',
  'number.not_confirmed': 'Sin confirmar',
  'number.texts': 'Novedades de vehículos por mensaje de texto',
  'number.texts_rates': 'Pueden aplicarse tarifas de mensajes y datos.',
  'number.texts_stopped':
    'Respondiste STOP. Para volver a activar los mensajes, envía START al (248) 218-9490.',
  'number.texts_error':
    'No pudimos guardar tu elección sobre los mensajes. Inténtalo de nuevo.',
  'number.change': 'Cambiar número',
  'number.remove': 'Eliminar número',
  'number.keep': 'Conservarlo',
  'number.remove_title': '¿Eliminar {{phone}}?',
  'number.remove_title_unnamed': '¿Eliminar tu número de teléfono?',
  'number.remove_body':
    'No podrás iniciar sesión con él y dejarás de recibir mensajes de texto de DIMO. Podrás seguir iniciando sesión con {{email}}.',
  'number.error_remove': 'No pudimos eliminar tu número. Inténtalo de nuevo.',
  'number.error_remove_support': 'No podemos eliminar tu número.',
  'number.remove_unknown':
    'No pudimos comprobar si tu número se eliminó. Inténtalo de nuevo para verlo.',
  'number.error_load': 'No pudimos cargar tu número de teléfono. Inténtalo de nuevo.',
  'sms_consent.title': 'Envíenme mensajes de texto sobre mis vehículos',
  'sms_consent.text':
    'Acepto recibir mensajes de texto de DIMO sobre mis vehículos y mis conversaciones con el asistente de IA en este número. La frecuencia de los mensajes varía. Pueden aplicarse tarifas de mensajes y datos. Responde STOP para darte de baja o HELP para obtener ayuda. El consentimiento no es una condición de compra. Consulta nuestros <termsLink>Términos del Servicio</termsLink> y <privacyLink>Política de Privacidad</privacyLink>.',
  'sms_consent.on':
    'Las novedades de tus vehículos por SMS están activadas para {{phone}}. Puedes desactivarlas en la configuración.',
  'sms_consent.stopped':
    'Las novedades de vehículos están desactivadas para este número porque respondió STOP. Para volver a activarlas, envía START al (248) 218-9490.',
  'sms_consent.not_saved':
    'No pudimos guardar tu elección sobre los mensajes de texto. Puedes activarlos más tarde en la app DIMO.',
  'otp.in_seconds': 'en {{seconds}} s',
  'otp.label': 'Código de verificación',
  'otp.digit_label': 'Dígito {{index}} de 6',
  'otp.verify': 'Verificar',
  'otp.verifying': 'Verificando…',
  'otp.resend': 'Enviar un código nuevo',
  'otp.resent': 'Te enviamos un código nuevo.',
  'otp.error.send': 'No se pudo enviar el código. Inténtalo de nuevo.',
  'otp.error.verify': 'Ese código no funcionó. Revísalo e inténtalo de nuevo.',
  'otp.error.try_again': 'No se pudo iniciar sesión en este momento. Inténtalo de nuevo.',
  'otp.error.passkey_unknown':
    'No reconocemos esa clave de acceso. Usa el código que te enviamos.',
  'otp.error.passkey':
    'No se pudo usar tu clave de acceso. Inténtalo de nuevo o usa el código que te enviamos.',
  'otp.body_phone': 'Enviamos un código de 6 dígitos al {{phone}}. Vence en 5 minutos.',
  'otp.use_email': 'Usar el correo',
  'otp.contact_support': 'Contactar al soporte',
  'otp.error.used': 'El código falló tres veces.',
  'otp.error.used_next': 'Envía un código nuevo para continuar.',
  'otp.error.locked': 'Demasiados intentos. Inténtalo de nuevo en {{time}}.',
  'otp.error.locked_next': 'O inicia sesión con tu correo.',
  'otp.error.support': 'No podemos iniciar tu sesión con este número.',
  'otp.error.support_next':
    'Comunícate con el soporte de DIMO para que podamos resolverlo.',
  'signup.relay.title': 'Apple está ocultando tu correo',
  'signup.relay.body':
    'Estás iniciando sesión con {{email}}, una dirección que Apple creó para ocultar la tuya. Esto crea una cuenta de DIMO nueva, separada de cualquier cuenta que tengas con tu propio correo. Los vehículos y lo que compartes se quedan en la cuenta donde están.',
  'signup.relay.create': 'Crear una cuenta nueva',
  'signup.relay.use_email': 'Usar mi correo',
  'signup.relay.hint':
    'Para compartir tu propio correo a través de Apple, deja de usar Iniciar sesión con Apple para DIMO en los ajustes de tu cuenta de Apple y vuelve a intentarlo.',
  'create.title': 'Crea una clave de acceso',
  'create.body':
    'Tu cuenta DIMO inicia sesión con una clave de acceso en lugar de una contraseña.',
  'create.benefit_biometric':
    'Inicia sesión con tu huella digital, tu rostro o el PIN del dispositivo',
  'create.benefit_nothing_to_remember': 'Nada que recordar ni escribir',
  'create.benefit_phishing':
    'No se puede robar con phishing ni reutilizar en otros sitios',
  'create.cta': 'Crear clave de acceso',
  'create.creating': 'Creando tu cuenta. Puede tardar un minuto.',
  'create.error': 'No se pudo crear tu cuenta. Inténtalo de nuevo.',
  'create.error_support':
    'No podemos iniciar tu sesión ni crear una cuenta con este correo. Comunícate con el soporte de DIMO.',
  'passkey_offer.title': 'Inicia sesión más rápido la próxima vez',
  'passkey_offer.body':
    'Agrega una clave de acceso para {{email}} en este dispositivo. La próxima vez, inicia sesión con tu huella digital, tu rostro o el PIN del dispositivo en lugar de un código.',
  'passkey_offer.add': 'Agregar clave de acceso',
  'passkey_offer.adding': 'Agregando tu clave de acceso…',
  'passkey_offer.not_now': 'Ahora no',
  'passkey_offer.added': 'Clave de acceso agregada.',
  'passkey_offer.exists': 'Este dispositivo ya tiene una clave de acceso para {{email}}.',
  'passkey_offer.error':
    'No se pudo agregar la clave de acceso. Puedes seguir usando códigos por correo.',

  // Plain sign-in done, and signing out
  'login_done.title': 'Iniciaste sesión',
  'app_sign_in.loading': 'Iniciando sesión en {{appName}}…',
  'app_sign_in.error.title': 'No se pudo iniciar sesión en {{appName}}',
  'app_sign_in.error.body': 'Revisa tu conexión e inténtalo de nuevo.',
  'app_sign_in.refused':
    'DIMO no pudo iniciar tu sesión en esta app. Comunícate con el equipo de soporte de la app.',
  'account.signed_in_as': 'Sesión iniciada como {{email}}',
  'logout.signing_out': 'Cerrando sesión…',

  // The email as part of the app's request
  'email.item': 'Correo electrónico',
  'request.about_you': 'Sobre ti',
  'request.about_vehicles': 'Sobre tus vehículos',
  'consent.title': 'Continuar en {{appName}}',
  'consent.optional':
    '{{appName}} quiere tu dirección de correo electrónico. Puedes continuar sin compartirla.',
  'consent.required':
    '{{appName}} necesita tu dirección de correo electrónico para continuar.',
  'consent.share_and_continue': 'Compartir y continuar',
  'email.share_title': 'Compartir mi correo con {{appName}}',
  'email.required': 'Obligatorio',

  // Sharing vehicles
  'share.title': '{{appName}} quiere acceder a tus vehículos',
  'share.access_label': 'Acceso solicitado',
  'share.also_asks': 'Ahora también pide {{list}}',
  'share.permissions_hint': 'Toca un elemento para no compartirlo.',
  'share.details': 'Detalles',
  'share.details_label': 'Qué incluye y condiciones completas',
  'share.vehicles_heading': 'Tus vehículos',
  'share.select_all': 'Seleccionar todos',
  'share.select_page': 'Seleccionar página',
  'share.deselect_all': 'Quitar selección',
  'share.group.ready': 'Listos para compartir',
  'share.group.shared': 'Ya compartidos',
  'share.group.unsupported': 'No se pueden compartir',
  'share.add_vehicle': 'Agregar un vehículo',
  'share.unsupported.vehicles': '{{appName}} solo pidió vehículos específicos.',
  'share.unsupported.makes': '{{appName}} solo funciona con vehículos {{makes}}.',
  'share.unsupported.powertrains':
    '{{appName}} solo funciona con vehículos {{powertrains}}.',
  'share.unsupported.makes_powertrains':
    '{{appName}} solo funciona con vehículos {{powertrains}} de {{makes}}.',
  'share.cta.select': 'Selecciona un vehículo',
  'share.cta.share_one': 'Compartir 1 vehículo',
  'share.cta.share_many': 'Compartir {{count}} de vehículos',
  'share.cta.share_other': 'Compartir {{count}} vehículos',
  'share.cta.update_one': 'Actualizar 1 vehículo',
  'share.cta.update_many': 'Actualizar {{count}} de vehículos',
  'share.cta.update_other': 'Actualizar {{count}} vehículos',
  'share.cta.mixed': 'Compartir {{share}} · Actualizar {{update}}',
  'share.hint.select': 'Elige al menos un vehículo para compartir.',
  'share.hint.permissions': 'Activa al menos un elemento para compartir.',
  'share.hint.not_only_documents':
    'Los documentos no se pueden compartir solos. Activa al menos otro elemento.',
  'share.sharing': 'Compartiendo…',
  'share.keep_open':
    'Mantén esta ventana abierta hasta que termine. Tarda unos segundos por vehículo.',
  'share.error.title': 'No se pudieron compartir tus vehículos',
  'share.error.body': 'No se compartió nada. Revisa tu conexión e inténtalo de nuevo.',
  'share.sign_in_error.body':
    'Tus vehículos ya están compartidos. Inténtalo de nuevo para terminar de iniciar sesión.',
  'share.load_error.title': 'No se pudieron cargar tus vehículos',
  'share.load_error.body': 'Revisa tu conexión e inténtalo de nuevo.',
  'share.empty.title': 'Aún no tienes vehículos conectados',
  'share.empty.body':
    'Conecta un vehículo en la app DIMO y luego vuelve para compartirlo.',
  'share.empty.body_connect':
    'Conecta un Tesla aquí con su cuenta de Tesla. Los demás vehículos se conectan en la app DIMO.',
  'share.all_shared.title': 'Ya compartiste todos tus vehículos',
  'share.all_shared.body':
    'No hay nada nuevo para compartir. Puedes administrar cada vehículo abajo.',
  'store.app_store': 'App Store',
  'store.google_play': 'Google Play',
  'pager.page': 'Página {{page}}',
  'pager.previous': 'Anterior',
  'pager.next': 'Siguiente',

  // Powertrains, as they fit share.unsupported.* ("… con vehículos eléctricos")
  'powertrain.BEV': 'eléctricos',
  'powertrain.PHEV': 'híbridos enchufables',
  'powertrain.HEV': 'híbridos',
  'powertrain.ICE': 'de gasolina',
  'powertrain.FCEV': 'de pila de combustible de hidrógeno',

  // A vehicle in a list
  'vehicle.name': '{{year}} {{make}} {{model}}',
  'vehicle.id': 'ID {{id}}',
  'vehicle.not_shared': 'Aún no compartido',
  'vehicle.shared': 'Compartido',
  'vehicle.shared_until': 'Hasta el {{date}}',
  'vehicle.shared_no_end': 'Sin vencimiento',
  'vehicle.needs_update': 'Requiere actualización',
  'vehicle.adds': 'Agrega {{list}}',
  'vehicle.removes': 'Quita {{list}}',
  'vehicle.unsupported': 'Esta app no lo admite',
  'vehicle.checking': 'Revisando las condiciones…',
  'vehicle.manage': 'Administrar',
  'vehicle.manage_label': 'Administrar el acceso a {{vehicle}}',
  'chip.new': 'Nuevo',
  'chip.updated': 'Actualizado',
  'chip.stopped': 'Detenido',
  'chip.not_updated': 'Sin actualizar',

  // The terms sheet behind "Details"
  'terms.title': 'Qué incluye',
  'terms.access': 'Acceso',
  'terms.duration': 'Duración',
  'terms.duration_until':
    'El acceso termina el {{date}}. Puedes dejar de compartir antes en cualquier momento.',
  'terms.full': 'Condiciones completas',

  // Managing one shared vehicle
  'manage.status': 'Compartido con {{appName}}',
  'manage.until': 'Hasta el {{date}}',
  'manage.no_end': 'Sin fecha de vencimiento',
  'manage.access_heading': 'A qué puede acceder {{appName}}',
  'manage.update_title': '{{appName}} pide más acceso',
  'manage.update_body': 'Actualizar agrega {{list}}. Todo lo demás queda igual.',
  'manage.update_remove_body':
    'Actualizar agrega {{added}} y quita {{removed}}. Todo lo demás queda igual.',
  'manage.remove_title': 'Desactivaste parte del acceso',
  'manage.remove_body': 'Actualizar quita {{list}}. Todo lo demás queda igual.',
  'manage.update_note': 'Después de actualizar, seguirá compartido hasta el {{date}}.',
  'manage.update_note_no_end':
    'Después de actualizar, seguirá compartido sin fecha de vencimiento.',
  'manage.extend_note':
    'Al extender, este vehículo seguirá compartido hasta el {{date}}.',
  'manage.no_end_note':
    'Compartido sin fecha de vencimiento. Deja de compartir cuando quieras.',
  'manage.extend': 'Extender 1 año',
  'manage.update': 'Actualizar permisos',
  'manage.stop': 'Dejar de compartir',
  'manage.busy.revoke': 'Deteniendo…',
  'manage.busy.extend': 'Extendiendo…',
  'manage.busy.update': 'Actualizando…',
  'manage.error.title': 'No se pudo cambiar el acceso',
  'manage.error.body': 'No se cambió nada. Revisa tu conexión e inténtalo de nuevo.',
  // Vehículos en el org host
  'cars.grantee': 'El acceso es para',
  'share.signs_in_to': 'También inicia tu sesión en',
  'cars.abilities': 'Qué puede leer',
  'cars.ability.location_precise': 'Ubicación precisa',
  'cars.ability.events': 'Eventos del vehículo',
  'cars.unfinished': 'Sin terminar',
  'cars.finish': 'Terminar',
  'cars.finish_label': 'Terminar {{vehicle}}',
  'cars.finish_error': 'No se pudo terminar el vehículo',
  'cars.adding': 'Agregando…',
  'cars.add_error': 'No se pudo agregar un vehículo',
  'cars.empty': 'Aún no tienes vehículos. Agrega uno para compartirlo.',
  'cars.refused': 'Esta solicitud pide {{name}}, que no se puede compartir aquí.',
  'cars.refused_none': 'Esta solicitud no indica qué compartir.',
  'cars.access_heading': 'Quién tiene acceso',
  'cars.access_none': 'Nadie más tiene acceso.',
  'cars.access_error': 'No se pudo cargar quién tiene acceso',
  'cars.name': 'Nombre',
  'cars.name_required': 'Escribe un nombre',
  'cars.vin_invalid': 'Este VIN no es válido',
  'cars.no_match': 'No se encontraron coincidencias',
  'cars.more': 'Ver más',
  'cars.save_error': 'No se pudo guardar el nombre del vehículo',
  'cars.save_error_body':
    'El vehículo se agregó sin él. Inténtalo de nuevo o vuelve atrás para dejarlo así.',
  'cars.deleted_soft': 'Eliminado, historial conservado',
  'cars.deleted_hard': 'Eliminado',
  'cars.sold': 'Vendido',
  // Deleting a car on the org host
  'car_delete.action': 'Eliminar vehículo',
  'car_delete.title': 'Eliminar {{vehicle}}',
  'car_delete.choose': 'Elige qué pasa con sus datos.',
  'car_delete.soft.title': 'Conservar el historial para las apps con las que compartí',
  'car_delete.soft.body':
    'Las apps con las que compartiste este vehículo conservan sus datos hasta la eliminación. Su acceso en vivo termina.',
  'car_delete.hard.title': 'Eliminar todo',
  'car_delete.hard.body':
    'Todas las apps, y tú también, pierden el acceso a los datos de este vehículo de tu periodo como propietario, y los datos guardados se borran.',
  'car_delete.note':
    'Los datos de antes de que fueras propietario de este vehículo no se ven afectados. La eliminación no se puede deshacer, y conservar el historial no se puede cambiar después a eliminar todo.',
  'car_delete.prior_eras':
    'Los datos de tus periodos anteriores como propietario de este vehículo (por ejemplo, antes de un cambio de clave o antes de que lo volvieras a comprar) no se borrarán.',
  'car_delete.prior_eras_unknown':
    'No pudimos comprobar si hay datos de tus periodos anteriores como propietario de este vehículo (por ejemplo, antes de un cambio de clave o antes de que lo volvieras a comprar). Si los hay, no se borrarán.',
  'car_delete.checking': 'Comprobando…',
  'car_delete.check_error': 'No se pudo comprobar este vehículo',
  'car_delete.confirm.title': '¿Eliminar {{vehicle}}?',
  'car_delete.confirm.body': 'Elegiste “{{choice}}”. Esto no se puede deshacer.',
  'car_delete.confirm.keep': 'Conservar el vehículo',
  'car_delete.deleting': 'Eliminando…',
  'car_delete.done.title': 'Vehículo eliminado',
  'car_delete.done.soft':
    'Las apps con las que lo compartiste conservan su historial hasta ahora. Su acceso en vivo terminó.',
  'car_delete.done.hard':
    'Nadie puede acceder a sus datos de tu periodo como propietario, y los datos guardados se borrarán.',
  'car_delete.done_action': 'Listo',
  'car_delete.already.title': 'Este vehículo ya estaba eliminado',
  'car_delete.already.soft':
    'Se eliminó conservando su historial para las apps con las que lo compartiste.',
  'car_delete.already.hard': 'Se eliminó todo lo de tu periodo como propietario.',
  'car_delete.not_controlled.title': 'Este vehículo no se puede eliminar aquí',
  'car_delete.not_controlled.body': 'Ya no es tuyo: se vendió o se transfirió.',
  'car_delete.incomplete.title': 'La eliminación aún no está confirmada',
  'car_delete.incomplete.body':
    'Se envió, pero no se confirmó, así que es posible que el vehículo ya esté eliminado. Inténtalo de nuevo para terminarla.',
  'car_delete.stale.title': 'El vehículo cambió mientras se eliminaba',
  'car_delete.stale.body':
    'Esta eliminación no se aplicó. Continúa para volver a comprobar el vehículo.',
  'car_delete.clock.title': 'No se pudo sincronizar la hora con el servidor',
  'car_delete.clock.body':
    'No se eliminó nada. Inténtalo de nuevo. Si sigue pasando, comprueba que la fecha y la hora de tu dispositivo se configuren automáticamente.',
  'car_delete.error.title': 'No se pudo eliminar el vehículo',
  'car_delete.error.body': 'No se eliminó nada. Revisa tu conexión e inténtalo de nuevo.',
  'car_delete.not_now': 'Ahora no',
  'car_delete.custody_missing.title': 'La clave de este vehículo no está en tu cuenta',
  'car_delete.custody_missing.body':
    'Es posible que se haya vendido o que su clave se haya movido a otra cuenta. No se eliminó nada.',
  'car_delete.unknown.title': 'No se encontró este vehículo en tu cuenta',
  'car_delete.unknown.body': 'No se eliminó nada.',
  'car_delete.cancelled': 'Cancelado. No se eliminó nada.',
  'stop.title': '¿Dejar de compartir este vehículo?',
  'stop.body':
    '{{appName}} perderá el acceso a tu {{vehicle}}. Puedes volver a compartirlo cuando quieras.',
  'stop.confirm': 'Dejar de compartir',
  'stop.keep': 'Seguir compartiendo',

  // Done screens after sharing
  'success.shared_title_one': 'Compartiste 1 vehículo con {{appName}}',
  'success.shared_title_many': 'Compartiste {{count}} de vehículos con {{appName}}',
  'success.shared_title_other': 'Compartiste {{count}} vehículos con {{appName}}',
  'success.shared_body_one': '{{appName}} puede acceder a él hasta el {{date}}.',
  'success.shared_body_many': '{{appName}} puede acceder a ellos hasta el {{date}}.',
  'success.shared_body_other': '{{appName}} puede acceder a ellos hasta el {{date}}.',
  'success.shared_body_no_end_one':
    '{{appName}} puede acceder a él hasta que dejes de compartirlo.',
  'success.shared_body_no_end_many':
    '{{appName}} puede acceder a ellos hasta que dejes de compartirlos.',
  'success.shared_body_no_end_other':
    '{{appName}} puede acceder a ellos hasta que dejes de compartirlos.',
  'success.updated_title_one': 'Se actualizó el acceso a 1 vehículo',
  'success.updated_title_many': 'Se actualizó el acceso a {{count}} de vehículos',
  'success.updated_title_other': 'Se actualizó el acceso a {{count}} vehículos',
  'success.updated_body': '{{appName}} ya tiene el acceso que pidió.',
  'success.extended_title': 'Acceso extendido',
  'success.extended_body':
    'Tu {{vehicle}} seguirá compartido con {{appName}} hasta el {{date}}.',
  'success.stopped_title': 'Dejaste de compartir',
  'success.stopped_body': '{{appName}} ya no tiene acceso a tu {{vehicle}}.',
  'success.skipped_title_one': '1 vehículo no se actualizó',
  'success.skipped_title_many': '{{count}} de vehículos no se actualizaron',
  'success.skipped_title_other': '{{count}} vehículos no se actualizaron',
  'success.skipped_body_one':
    'Sigue compartido como antes. Puedes actualizarlo más tarde desde la lista de vehículos.',
  'success.skipped_body_many':
    'Siguen compartidos como antes. Puedes actualizarlos más tarde desde la lista de vehículos.',
  'success.skipped_body_other':
    'Siguen compartidos como antes. Puedes actualizarlos más tarde desde la lista de vehículos.',
  // Sharing account documents
  'docs.title': '{{appName}} quiere acceder a tus documentos',
  'docs.allow': 'Permitir acceso',
  'docs.error.title': 'No se pudieron compartir tus documentos',
  'docs.error.body': 'No se compartió nada. Revisa tu conexión e inténtalo de nuevo.',
  'success.docs_title': 'Documentos compartidos con {{appName}}',
  'success.docs_body':
    '{{appName}} puede ver tus documentos de conductor hasta el {{date}}.',
  'success.docs_body_no_end':
    '{{appName}} puede ver tus documentos de conductor hasta que dejes de compartirlos.',
  // Importar el seguro desde la aseguradora, en la pantalla de documentos
  'insurance.title': 'Agrega tu tarjeta de seguro',
  'insurance.body':
    'Importa tu tarjeta de seguro y los documentos de tu póliza directamente desde tu aseguradora.',
  'insurance.import': 'Importar desde tu aseguradora',
  'insurance.importing.title': 'Importando tus documentos del seguro…',
  'insurance.importing.body': 'Normalmente tarda menos de un minuto.',
  'insurance.importing.slow':
    'Esto está tardando más de lo normal. Puedes continuar; los documentos se agregarán a tu guantera de DIMO cuando tu aseguradora los envíe.',
  'insurance.allow_hint':
    'Podrás permitir el acceso cuando terminen de importarse tus documentos del seguro.',
  'insurance.imported.title': 'Documentos del seguro agregados',
  'insurance.imported.body_one':
    '{{count}} documento ya está en tu guantera de DIMO, listo para compartir.',
  'insurance.imported.body_many':
    '{{count}} de documentos ya están en tu guantera de DIMO, listos para compartir.',
  'insurance.imported.body_other':
    '{{count}} documentos ya están en tu guantera de DIMO, listos para compartir.',
  'insurance.none.title': 'No se encontró un seguro de auto',
  'insurance.none.body':
    'No encontramos una póliza de auto con esa aseguradora. Prueba con otra cuenta de aseguradora.',
  'insurance.done': 'Listo',
  'insurance.unavailable':
    'La importación del seguro no está disponible en este momento.',
  'insurance.error.not_authenticated':
    'No pudimos iniciar sesión en tu aseguradora con esos datos. Inténtalo de nuevo.',
  'insurance.error.insufficient_credentials':
    'Tu aseguradora necesita más datos para iniciar sesión. Inténtalo de nuevo.',
  'insurance.error.identity_verification':
    'No se completó la verificación de identidad con tu aseguradora. Inténtalo de nuevo.',
  'insurance.error.provider':
    'Tu aseguradora no responde en este momento. Inténtalo de nuevo más tarde.',
  'insurance.error.connect':
    'Algo salió mal al conectar con tu aseguradora. Inténtalo de nuevo.',
  'insurance.error.import_failed': 'No se pudieron importar tus documentos del seguro.',
  'insurance.error.reconnect':
    'Tu aseguradora necesita que vuelvas a iniciar sesión. Importa desde tu aseguradora para volver a conectarla.',
  'insurance.error.session_expired':
    'Tu sesión de DIMO expiró. Vuelve a iniciar sesión para terminar la importación.',
  'insurance.error.unreachable':
    'No pudimos conectar con DIMO para importar tus documentos. Inténtalo de nuevo.',
  'insurance.error.not_available':
    'La importación del seguro no está disponible en este momento.',
  // Transactions and message signing
  'tx.title': 'Aprobar una transacción',
  'tx.warning_title': 'Aprueba solo si confías en {{appName}}',
  'tx.warning_body':
    '{{host}} te pide firmar una transacción no estándar desde tu cuenta DIMO.',
  'tx.function': 'Función',
  'tx.parameters': 'Parámetros',
  'tx.none': 'Ninguno',
  'tx.address': 'Contrato',
  'tx.value': 'Valor',
  'tx.approve': 'Aprobar',
  'tx.approving': 'Aprobando…',
  'tx.reject': 'Rechazar',
  'tx.error': 'No se pudo completar la transacción. Inténtalo de nuevo.',
  'tx.done_title': 'Transacción completada',
  'tx.done_body': 'Se realizó correctamente y {{appName}} tiene los detalles.',
  'tx.view': 'Ver transacción',
  'tx.missing.title': 'Transacción no completada',
  'tx.missing.body':
    'No hay ninguna transacción para mostrar. Es posible que no se haya realizado.',
  'sign.title': 'Firmar un mensaje',
  'sign.warning_title': 'Firma solo si confías en {{appName}}',
  'sign.warning_body':
    '{{host}} te pide firmar un mensaje. La firma demuestra que controlas esta cuenta DIMO.',
  'sign.message': 'Mensaje',
  'sign.hash': 'Hash',
  'sign.show_full': 'Mostrar el mensaje completo',
  'sign.show_less': 'Mostrar menos',
  'sign.sign': 'Firmar',
  'sign.signing': 'Firmando…',
  'sign.error': 'No se pudo firmar el mensaje. Inténtalo de nuevo.',
  'sign.done_title': 'Mensaje firmado',
  'sign.done_body': '{{appName}} ya tiene la firma.',
  'sign.copy': 'Copiar firma',
  'sign.copied': 'Copiado',
  'sign.missing.title': 'Mensaje no firmado',
  'sign.missing.body':
    'No hay ninguna firma para mostrar. Es posible que el mensaje no se haya firmado.',
  'cancelled.title': 'Solicitud cancelada',
  'cancelled.body': 'No se compartió ni se firmó nada.',

  // Developer license setup
  'license.title': 'Licencia de desarrollador',
  'license.subtitle': 'Configurando el acceso a la API para {{appName}}',
  'license.step.mint': 'Acuñar la licencia de desarrollador',
  'license.step.register': 'Registrar la clave de API y la URI de redirección',
  'license.status.starting': 'Configurando tu licencia de desarrollador…',
  'license.status.minting': 'Paso 1 de 2: acuñando tu licencia de desarrollador…',
  'license.status.registering':
    'Paso 2 de 2: registrando la clave de API y la URI de redirección…',
  'license.status.generating': 'Generando tu clave de API…',
  'license.status.done': 'Listo',
  'license.existing.subtitle': 'Ya tienes una licencia de desarrollador',
  'license.existing.body':
    '{{host}} solicita acceso a la API. Tu cuenta ya tiene una licencia de desarrollador ({{clientId}}). ¿Tienes una clave de API para ella?',
  'license.existing.redirect':
    'En cualquier caso, {{uri}} se agrega como dirección de redirección.',
  'license.confirm.subtitle': '{{host}} solicita acceso a la API',
  'license.confirm.key':
    'Si continúas, se creará una licencia de desarrollador en tu cuenta y {{host}} recibirá una clave de API para ella.',
  'license.confirm.new_key':
    'Si continúas, {{host}} recibirá una nueva clave de API para tu licencia {{license}}.',
  'license.confirm.redirect':
    'También se agregará {{uri}} como dirección de redirección.',
  'license.confirm.warning':
    'Una clave de API permite que {{host}} actúe en nombre de esta licencia, lo que incluye leer lo que otras personas comparten con ella. Continúa solo si confías en {{host}}.',
  'license.not_owner': 'Esta licencia de desarrollador no está en tu cuenta.',
  'license.no_redirect_uri': 'La app no indicó adónde enviar la clave de API.',
  'license.existing.has_key': 'Sí, tengo mi clave de API',
  'license.existing.new_key': 'No, generar una nueva clave de API',
  'license.error': 'No se pudo terminar de configurar la licencia de desarrollador.',

  // Adding a vehicle
  'add.title': 'Agregar un vehículo',
  'add.tesla': 'Conectar un Tesla',
  'add.tesla_body': 'Inicia sesión con tu cuenta de Tesla. No necesitas un adaptador.',
  'add.other': 'Otro vehículo',
  'add.tabs_label': 'Buscar el vehículo por',
  'add.tab.make_model': 'Marca, modelo, año',
  'add.tab.vin': 'VIN',
  'add.country': 'País donde está el vehículo',
  'add.vin': 'VIN (número de identificación del vehículo)',
  'add.vin_placeholder': '1N6AD0EVXCC459517',
  'add.check': 'Verificar compatibilidad',
  'compat.checking': 'Verificando compatibilidad…',
  'compat.supported': 'Tu {{vehicle}} es compatible',
  'compat.unsupported_generic': 'Este vehículo no es compatible',
  'compat.supported_body': 'Ahora conéctalo y luego compártelo con {{appName}}.',
  'compat.unsupported_body':
    'DIMO todavía no puede conectar este vehículo. Prueba con otro.',
  'compat.add': 'Agregar este vehículo',
  'compat.try_another': 'Probar con otro vehículo',
  'device.title': 'Conecta tu {{vehicle}}',
  'device.body':
    'Este vehículo necesita un adaptador DIMO para conectarse a {{appName}}. Los adaptadores se configuran en la app móvil de DIMO.',
  'device.image_alt': 'Adaptador DIMO',
  'device.open_app': 'Abrir la app DIMO',
  'device.shop': 'Comprar adaptadores',
  'device.later': 'Más tarde',

  // Connecting a Tesla
  'tesla.sign_in.title': 'Conecta tu Tesla',
  'tesla.sign_in.body':
    'Inicia sesión en Tesla y permite que DIMO lea los datos de tu vehículo. Tú eliges qué recibe {{appName}} una vez conectado.',
  'tesla.sign_in.asks': 'Tesla te pedirá que permitas',
  'tesla.perm.info': 'Información del vehículo',
  'tesla.perm.location': 'Ubicación del vehículo',
  'tesla.perm.profile': 'Perfil',
  'tesla.perm.commands': 'Comandos del vehículo',
  'tesla.perm.charging': 'Gestión de carga',
  'tesla.required': 'Obligatorio',
  'tesla.recommended': 'Recomendado',
  'tesla.perm.optional_note':
    'Puedes dejar fuera los recomendados. Los comandos del vehículo y la gestión de carga permiten que DIMO, y las apps con las que compartas el control, hagan cosas como desbloquear tu vehículo o iniciar la carga.',
  'tesla.authorize.cta': 'Ir a Tesla',
  'tesla.price':
    'Los datos de un Tesla necesitan un plan de DIMO: {{price}} al mes por vehículo, después de {{days}} días gratis si el vehículo es nuevo en DIMO. Lo inicias cuando tu vehículo esté conectado. Si vives en Chile o Japón, no lo necesitas.',
  'tesla.price_unknown':
    'Los datos de un Tesla necesitan un plan de DIMO. Verás el precio antes de pagar.',
  'tesla.notice.refused':
    'No terminaste de iniciar sesión en Tesla. No ha cambiado nada.',
  'tesla.notice.missing_scopes':
    'DIMO necesita la información y la ubicación de tu vehículo. Permite ambas en la página de Tesla.',
  'tesla.notice.code_used':
    'Ese inicio de sesión en Tesla ya se usó o venció. Inicia sesión en Tesla otra vez.',
  'tesla.notice.login_again':
    'Tu sesión de Tesla venció. Inicia sesión otra vez para seguir desde aquí.',
  'tesla.notice.other_account':
    'Tu {{vehicle}} no está en esa cuenta de Tesla. Inicia sesión con la cuenta en la que está.',
  'tesla.cars.title': 'Elige tu Tesla',
  'tesla.cars.body': 'Conecta uno ahora. Después puedes agregar los demás.',
  'tesla.cars.vin': 'VIN terminado en {{end}}',
  'tesla.cars.new': 'Listo para conectar',
  'tesla.cars.disconnected': 'Desconectado',
  'tesla.cars.connected': 'Ya está conectado',
  'tesla.cars.elsewhere': 'Está en otra cuenta de DIMO. Aun así puedes conectarlo.',
  'tesla.cars.connect': 'Conectar este vehículo',
  'tesla.cars.hint': 'Elige un vehículo para conectar.',
  'tesla.cars.none.title': 'No hay vehículos en esta cuenta de Tesla',
  'tesla.cars.none.body':
    'Inicia sesión con la cuenta de Tesla en la que está tu vehículo.',
  'tesla.other_account': 'Usar otra cuenta de Tesla',
  'tesla.to_vehicles': 'Volver a tus vehículos',
  'tesla.go_on': 'Continuar sin sus datos',
  'tesla.key.title': 'Agrega la llave virtual de DIMO',
  'tesla.key.body':
    'Tu vehículo solo envía datos a una app cuya llave virtual hayas agregado. Agrégala en la app de Tesla y luego vuelve aquí. Puedes quitarla en la app de Tesla cuando quieras.',
  'tesla.key.cta': 'Abrir la app de Tesla',
  'tesla.key.phone':
    '¿No tienes la app de Tesla en este dispositivo? En tu teléfono, abre: <url>{{url}}</url>',
  'tesla.toggle.title': 'Permite que tu vehículo envíe datos',
  'tesla.toggle.body':
    'En la pantalla de tu vehículo, abre Seguridad y activa “Permitir transmisión de datos de aplicaciones de terceros”. Luego verifica de nuevo.',
  'tesla.firmware.title': 'Actualiza el software de tu vehículo',
  'tesla.firmware.body':
    'Tu vehículo necesita la versión de software 2025.20 o posterior para enviar datos. Búscala en Controles > Software en la pantalla de tu vehículo, instala la actualización y luego verifica de nuevo.',
  'tesla.check_again': 'Verificar de nuevo',
  'tesla.unchanged': 'Tu vehículo aún no lo muestra. Puede tardar un minuto.',
  'tesla.later': 'Hacerlo más tarde',
  'tesla.later_note':
    'Si lo haces más tarde, tu vehículo se conecta a DIMO ahora, pero no envía datos hasta que termines, así que {{appName}} no recibirá ninguno. Puedes terminar en la app DIMO o eligiendo el vehículo aquí otra vez.',
  'tesla.plan.title': 'Inicia tu plan de DIMO',
  'tesla.plan.body':
    'Tu {{vehicle}} está conectado, pero no envía datos sin un plan. Si lo omites, {{appName}} no recibirá datos de él.',
  'tesla.plan.trial_one':
    'Gratis durante {{count}} día, luego {{price}} al mes por este vehículo',
  'tesla.plan.trial_many':
    'Gratis durante {{count}} días, luego {{price}} al mes por este vehículo',
  'tesla.plan.trial_other':
    'Gratis durante {{count}} días, luego {{price}} al mes por este vehículo',
  'tesla.plan.no_trial': '{{price}} al mes por este vehículo',
  'tesla.plan.not_needed': 'No necesitas un plan donde vives.',
  'tesla.plan.country': '¿Dónde vives?',
  'tesla.plan.country_hint':
    'Elige tu país para continuar. En algunos países no necesitas un plan.',
  'tesla.plan.stripe_trial_one':
    'La página segura de Stripe te pide una tarjeta. Hoy no pagas nada. Después de {{count}} día se cobran {{price}} al mes, más impuestos si corresponden, hasta que canceles.',
  'tesla.plan.stripe_trial_many':
    'La página segura de Stripe te pide una tarjeta. Hoy no pagas nada. Después de {{count}} días se cobran {{price}} al mes, más impuestos si corresponden, hasta que canceles.',
  'tesla.plan.stripe_trial_other':
    'La página segura de Stripe te pide una tarjeta. Hoy no pagas nada. Después de {{count}} días se cobran {{price}} al mes, más impuestos si corresponden, hasta que canceles.',
  'tesla.plan.stripe_pay':
    'Pagas hoy en la página segura de Stripe y luego cada mes hasta que canceles. Si corresponden impuestos, se suman ahí.',
  'tesla.plan.cancel': 'Puedes cancelar cuando quieras en account.dimo.org.',
  'tesla.plan.running':
    'Ya configuraste su plan, así que no pagarás otra vez. Si lo dejas aquí, el plan sigue hasta que lo canceles.',
  'tesla.plan.start_trial': 'Iniciar prueba gratis',
  'tesla.plan.pay': 'Ir al pago',
  'tesla.plan.not_now': 'Ahora no',
  'tesla.plan.cancelled': 'El plan no se inició',
  'tesla.plan.not_charged': 'No se te cobró nada.',
  'tesla.unconfirmed.title': 'Tu plan aún no está confirmado',
  'tesla.unconfirmed.body':
    'Terminaste la página de pago, pero la confirmación no ha llegado. Verifica de nuevo en un minuto. No se te cobrará dos veces.',
  'tesla.working.cars': 'Obteniendo tus vehículos de Tesla…',
  'tesla.working.checking': 'Verificando tu vehículo…',
  'tesla.working.creating': 'Conectando tu vehículo…',
  'tesla.working.finishing': 'Casi listo…',
  'tesla.working.plan': 'Verificando tu plan…',
  'tesla.working.confirming': 'Confirmando tu plan…',
  'tesla.working.starting': 'Activando el envío de datos de tu vehículo…',
  'tesla.working.keep_open': 'Puede tardar unos minutos. Mantén esta ventana abierta.',
  'tesla.failed.connect_title': 'No se pudo conectar tu Tesla',
  'tesla.failed.data_title': 'No se pudo activar el envío de datos de tu vehículo',
  'tesla.failed.slow_title': 'Tu Tesla aún se está conectando',
  'tesla.failed.still_connected':
    'Tu {{vehicle}} sigue conectado. Solo faltan sus datos.',
  'tesla.failed.network':
    'DIMO no respondió. Revisa tu conexión e inténtalo de nuevo. Si tu conexión está bien, prueba en unos minutos.',
  'tesla.failed.tesla_down':
    'Tesla no responde en este momento. Inténtalo de nuevo en unos minutos.',
  'tesla.failed.unsupported':
    'DIMO aún no puede leer ningún vehículo de esta cuenta de Tesla.',
  'tesla.failed.not_connectable':
    'Este vehículo no se puede conectar en este momento. Inténtalo de nuevo en unos minutos.',
  'tesla.failed.too_many_apps':
    'Demasiadas apps ya reciben datos de este vehículo. Quita una en tu cuenta de Tesla e inténtalo de nuevo.',
  'tesla.failed.mint_failed':
    'Tu vehículo no se conectó. No se te cobró nada y puedes intentarlo de nuevo sin problema.',
  'tesla.failed.mint_slow':
    'Está tardando más de lo normal y aún puede terminar. Verifica de nuevo para ver cómo va.',
  'tesla.failed.confirm': 'Necesitamos que confirmes que eres tú. Inténtalo de nuevo.',
  'tesla.failed.unknown':
    'Algo falló de nuestro lado. Inténtalo de nuevo en unos minutos.',
  'tesla.connected.title': 'Tu {{vehicle}} está conectado',
  'tesla.connected.data': 'Sus datos pueden tardar unos minutos en llegar.',
  'tesla.connected.no_data':
    'Aún no envía datos, así que {{appName}} no recibirá ninguno hasta que termines de configurarlo, en la app DIMO o agregándolo aquí otra vez.',

  // Connecting a Tesla

  'app.powered_by': 'Powered by DIMO',

  // The sharing contract, as summarized before signing. Display only: the
  // signed document is produced by the transactions SDK.
  'contract.intro':
    'Este contrato otorga permiso para funciones específicas de acceso a datos y de control en la plataforma DIMO.',
  'contract.agreeing': 'Esto es lo que aceptas:',
  'contract.summary': 'Resumen del contrato:',
  'contract.grantor': '- Otorgante: {{email}} (la entidad que otorga el permiso).',
  'contract.grantee': '- Beneficiario: {{appName}} (la entidad que recibe el permiso).',
  'contract.permissions': 'Permisos otorgados: {{permissions}}',
  'contract.files': 'Archivos solicitados: {{files}}',
  'contract.files_none': 'NINGUNO',
  'contract.effective': 'Fecha de entrada en vigor: {{date}}',
  'contract.expiration': 'Fecha de vencimiento: {{date}}.',
  'contract.details': 'Detalles:',
  'contract.details_access':
    '- Esta concesión da al beneficiario acceso a datos específicos del vehículo y a funciones de control, según se indica arriba.',
  'contract.details_template':
    '- Creado por la plataforma DIMO, versión 1.0 de esta plantilla de contrato.',
  'contract.outro':
    'Al firmar, ambas partes aceptan estas condiciones y el alcance de acceso especificado.',
  'contract.attachment': 'Anexo de la política',
  'contract.courtesy': 'Esta es una traducción de cortesía del texto en inglés.',
  'contract.original_note': 'Este es el original en inglés.',
  'contract.view_original': 'Ver en inglés',
  'contract.view_translation': 'Ver traducción',
  'contract.permission.GetNonLocationHistory':
    'NONLOCATION_TELEMETRY: datos del vehículo sin ubicación, como el nivel de combustible y el odómetro.',
  'contract.permission.ExecuteCommands':
    'COMMANDS: capacidad de enviar comandos al vehículo, como bloquear y desbloquear.',
  'contract.permission.GetCurrentLocation':
    'CURRENT_LOCATION: acceso a la ubicación actual del vehículo.',
  'contract.permission.GetLocationHistory':
    'ALLTIME_LOCATION: acceso al historial completo de ubicaciones del vehículo.',
  'contract.permission.GetVINCredential':
    'CREDENTIALS: acceso a credenciales y certificaciones guardadas, como registros de seguro y de servicio.',
  'contract.permission.GetLiveData': 'STREAMS: acceso a flujos de datos en tiempo real.',
  'contract.permission.GetRawData': 'RAW_DATA: acceso a los datos sin procesar.',
  'contract.permission.GetApproximateLocation':
    'APPROXIMATE_LOCATION: acceso a la ubicación aproximada del vehículo.',

  'apps.title': 'Apps conectadas',
  'apps.subtitle':
    'Apps que pueden usar tus datos de DIMO y apps con la sesión iniciada en este navegador.',
  'apps.section_data': 'Pueden acceder a tus datos',
  'apps.section_browser': 'Con la sesión iniciada en este navegador',
  'apps.vehicles_one': '{{count}} vehículo',
  'apps.vehicles_many': '{{count}} de vehículos',
  'apps.vehicles_other': '{{count}} vehículos',
  'apps.documents': 'Tus documentos',
  'apps.until': 'Hasta el {{date}}',
  'apps.stop': 'Dejar de compartir',
  'apps.stopping': 'Dejando de compartir…',
  'apps.keep': 'Seguir compartiendo',
  'apps.stop_title': '¿Dejar de compartir con {{appName}}?',
  'apps.stop_body':
    '{{appName}} pierde el acceso a partir de ahora. Conserva los datos que ya tenga.',
  'apps.sign_out_here': 'Cerrar sesión aquí',
  'apps.sign_out_note':
    'Cierra la sesión de {{appName}} en el inicio de sesión de DIMO de este navegador. Es posible que la app siga con la sesión iniciada hasta que termine su sesión.',
  'apps.unknown_app': 'Cuenta {{address}}',
  'apps.empty': 'Ninguna app puede acceder a tus datos.',
  'apps.embedded': 'Abre esta página en su propia ventana.',
  'apps.error.load': 'No se pudieron cargar tus apps. Inténtalo de nuevo.',
  'apps.error.stop':
    'No se pudo dejar de compartir con {{appName}}. Revisa la lista e inténtalo de nuevo.',
  'apps.stop_waiting': 'Dejando de compartir… esto puede tardar un minuto.',
  'apps.stop_slow':
    'Esto está tardando más de lo normal. Vuelve a revisar en unos minutos.',
  'apps.check_again': 'Revisar de nuevo',

  // A step that signs, embedded (frameGuard)
  'frame.own_window.title': 'Continúa en una ventana nueva',
  'frame.own_window.message':
    'Por tu seguridad, este paso no se ejecuta dentro de otro sitio. Ábrelo en una ventana nueva para continuar.',
  'frame.own_window.message_app':
    'Por tu seguridad, este paso no se ejecuta dentro de otro sitio. Vuelve a la app y ábrelo en una ventana nueva.',
  'frame.own_window.open': 'Abrir en una ventana nueva',
};

export default es;
