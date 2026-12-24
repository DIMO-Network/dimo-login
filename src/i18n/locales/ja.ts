import type { LocaleResources } from '../types';

/**
 * Japanese copy. Terms follow DIMO Driver's Japanese (権限, 共有, 共有を停止,
 * 有効期限, 無期限, 位置情報). App names, brand names, vehicle names and email
 * addresses stay as they are. Japanese has a single plural form, so only the
 * `_other` keys exist.
 */
const ja: LocaleResources = {
  'app.document_title': 'DIMOでログイン',
  'app.document_title_brand': '{{name}}でサインイン',
  'app.logo_alt': '{{name}}のロゴ',
  'app.language': '言語',

  'common.back': '戻る',
  'common.cancel': 'キャンセル',
  'common.continue': '続行',
  'common.close': '閉じる',
  'common.clear': 'クリア',
  'common.try_again': '再試行',
  'common.log_out': 'ログアウト',
  'common.back_to_app': '{{appName}}に戻る',
  'common.select_placeholder': '選択してください',
  'common.search_placeholder': '入力して検索…',
  'common.app_developer_fallback': 'アプリの開発者',
  'common.error_detail': '詳細：{{detail}}',

  'loading.waiting_for_credentials': '準備しています…',
  'loading.still_working': '処理中です…',
  'loading.almost_there': 'もう少しで完了します',

  'signin.title_brand': '{{brandName}}でサインイン',
  'signin.title_default': 'DIMOでサインイン',
  'signin.title_alt': 'DIMOで{{appName}}にログイン',

  'email.invalid': '有効なメールアドレスを入力してください',

  'legal.notice_brand':
    '続行すると、{{brandName}}の<privacy>プライバシーポリシー</privacy>と<terms>利用規約</terms>に同意したものとみなされます',
  'legal.notice':
    '続行すると、<privacy>プライバシーポリシー</privacy>と<terms>利用規約</terms>に同意したものとみなされます',

  'error.missing_client_id.title': 'クライアントIDがありません',
  'error.missing_client_id.message':
    'アプリからクライアントIDが送信されていません。アプリの開発者にお問い合わせください。',
  'error.missing_redirect_uri.title': 'リダイレクトURIがありません',
  'error.missing_redirect_uri.message':
    'アプリからリダイレクトURIが送信されていません。有効なリダイレクトURIを設定するよう{{appName}}に依頼してください。',
  'error.untrusted_return.title': 'ここではこのサインインを完了できません',
  'error.untrusted_return.message':
    'このウィンドウで開始されたサインインではありません。アプリに戻って、そこからサインインしてください。',
  'error.untrusted_caller.title': 'このページからはこのサインインを開けません',
  'error.untrusted_caller.message':
    '開けるのは{{appName}}のサイトだけです。{{appName}}から始めてください。',
  'error.invalid_credentials.title': 'このアプリは正しく設定されていません',
  'error.invalid_credentials.message':
    'このアプリのDIMO認証情報を確認できなかったため、ここからサインインや共有はできません。アプリのサポート窓口にお問い合わせください。',
  'error.credentials_unavailable.title': 'このアプリを確認できませんでした',
  'error.credentials_unavailable.message':
    '確認しようとしましたが、DIMOから応答がありませんでした。接続を確認して、アプリからもう一度やり直してください。',
  'error.app_profile_missing.message':
    'このアプリはDIMOに名前とリダイレクトURIを公開していないため、ここからサインインや共有はできません。アプリのサポート窓口にお問い合わせください。',
  'error.app_profile_invalid.message':
    'このアプリがDIMOに公開している名前またはリダイレクトURIが無効なため、ここからサインインや共有はできません。アプリのサポート窓口にお問い合わせください。',
  'error.redirect_unpublished.message':
    'このアプリはDIMOに公開していない戻り先を指定したため、ここからサインインや共有はできません。アプリのサポート窓口にお問い合わせください。',
  'error.jkt_invalid.message':
    'このアプリからこのサインイン用の有効なキーが送られなかったため、ここからサインインできません。アプリのサポート窓口にお問い合わせください。',
  'error.missing_transaction_data.title': 'トランザクションデータがありません',
  'error.missing_transaction_data.message':
    'アプリから署名するトランザクションが送信されていません。設定を確認して再読み込みしてください。',
  'error.missing_message_data.title': 'メッセージデータがありません',
  'error.missing_message_data.message':
    'アプリから署名するメッセージが送信されていません。設定を確認して再読み込みしてください。',
  'error.invalid_message.title': '無効なメッセージ',
  'error.invalid_message.message':
    '署名するメッセージは空でない文字列である必要があります。',
  'error.invalid_hash.title': '無効なハッシュ',
  'error.invalid_hash.message':
    '16進数のメッセージは、0xで始まる32バイトのハッシュである必要があります。',
  'error.reserved_message.title': 'このメッセージはここでは署名できません',
  'error.reserved_message.message':
    'これはDIMOのサインインまたは共有の同意書で、署名を求めるのはDIMOだけです。{{appName}}はこれを求めることはできません。',
  'error.missing_permissions.title': '権限が指定されていません',
  'error.missing_permissions.message': 'アプリが必要な権限を指定していません。',
  'error.invalid_permissions_format.title': '権限の形式が無効です',
  'error.invalid_permissions_format.message':
    '権限は0と1からなる最大{{max}}文字の文字列で指定してください。',
  'error.screen_load.title': 'この画面を読み込めませんでした',
  'error.screen_load.message': '接続を確認して、アプリからもう一度やり直してください。',

  'grant_unreadable.retry':
    '{{vehicle}}の現在の共有条件を読み取れませんでした。もう一度お試しください。',
  'grant_unreadable.unknown_permissions':
    '{{vehicle}}の現在の共有条件を読み取れませんでした。このバージョンのDIMOでは引き継げない権限が使われています。',
  'grant_unreadable.unverified_storage':
    '{{vehicle}}の現在の共有条件を読み取れませんでした。DIMOが検証できない場所に保存されています。',
  'grant_unreadable.other_app':
    '{{vehicle}}の現在の共有条件を読み取れませんでした。このアプリとの共有条件と一致しません。',
  'vehicle.fallback_name': '車両{{tokenId}}',

  'permission.GetNonLocationHistory.label': '車両データ',
  'permission.GetNonLocationHistory.description':
    '走行距離、燃料、バッテリーなどの情報。位置情報は含みません。',
  'permission.ExecuteCommands.label': 'ロックとロック解除',
  'permission.ExecuteCommands.description': '車両を遠隔でロック・ロック解除できます。',
  'permission.ExecuteCommands.caution': '車両を操作できます',
  'permission.GetCurrentLocation.label': '現在地',
  'permission.GetCurrentLocation.description': '車両がいまどこにあるか。',
  'permission.GetLocationHistory.label': '位置情報の履歴',
  'permission.GetLocationHistory.description': '過去の走行を含む、これまでの位置。',
  'permission.GetVINCredential.label': '証明情報',
  'permission.GetVINCredential.description':
    'VIN（車台番号）など、車両に関する検証済みの記録。',
  'permission.GetLiveData.label': 'リアルタイムデータ',
  'permission.GetLiveData.description': '発生と同時に届く車両のデータ。',
  'permission.GetRawData.label': '生データ',
  'permission.GetRawData.description': '車両から届く未加工のデータ。',
  'permission.GetApproximateLocation.label': 'おおよその位置',
  'permission.GetApproximateLocation.description':
    '正確な位置ではなく、車両があるおおよそのエリア。',
  'permission.unknown.label': '権限{{id}}',

  'document.vehicle': '車両の書類',
  'document.vehicle.description': '共有する車両の車検証や保険証券などの書類。',
  'document.driver': '運転者の書類',
  'document.driver.description': 'DIMOに追加した運転免許証などの書類。',
  'document.raw_vehicle': '車両書類の元ファイル',
  'document.raw_vehicle.description': '車両の書類としてアップロードした写真やPDF。',
  'document.raw_driver': '運転者書類の元ファイル',
  'document.raw_driver.description': '運転者の書類としてアップロードした写真やPDF。',
  'document.other': 'その他のファイル',

  'share_end.until': '{{date}}まで',
  'share_end.no_end': '無期限',

  'signin.subtitle': '{{appName}}に移動します',
  'signin.choose_title': 'アカウントを選択',
  'signin.remove_account': '{{email}}をこのデバイスから削除',
  'signin.back_to_accounts': 'アカウント一覧に戻る',
  'signin.email_label': 'メールアドレス',
  'signin.email_placeholder': 'you@example.com',
  'signin.continue': '続行',
  'signin.continue_as': '{{email}}で続行',
  'signin.other_account': '別のアカウントを使用',
  'signin.or': 'または',
  'signin.google': 'Googleで続行',
  'signin.apple': 'Appleで続行',
  'signin.passkey': 'パスキーでサインイン',
  'signin.signing_in': 'サインインしています…',
  'signin.error.details':
    'アカウント情報を取得できませんでした。もう一度お試しください。',
  'signin.error.oauth':
    'GoogleまたはAppleでのサインインを完了できませんでした。もう一度お試しください。',
  'signin.error.storage':
    'このブラウザはサイトデータの保存をブロックしています。この手順には保存が必要です。許可してから、もう一度お試しください。',
  'signin.error.no_email':
    'このアカウントはDIMOにメールアドレスを共有していません。別の方法でサインインしてください。',
  'signin.error.passkey_unknown':
    'そのパスキーに対応するアカウントが見つかりませんでした。メールアドレスを入力してサインインしてください。',
  'signin.error.passkey':
    'パスキーを使用できませんでした。もう一度お試しいただくか、メールアドレスを入力してください。',
  'signin.error.passkey_other_account':
    'そのパスキーは別のアカウントのものです。コードを使うか、{{email}} のパスキーを使ってください。',
  'signin.error.not_ready':
    'アカウントの準備がまだできていません。もう一度お試しください。',
  'signin.error.email_unverified':
    'このアカウントのメールアドレスは確認されていません。GoogleまたはAppleで確認するか、別の方法でサインインしてください。',

  'passkey.title': '本人確認',
  'passkey.body':
    '{{email}}のパスキー（指紋、顔認証、または端末のPIN）を使って確認します。',
  'passkey.waiting': 'パスキーを待っています…',
  'passkey.cta': 'パスキーを使用',
  'passkey.email_code': '代わりにメールでコードを受け取る',
  'passkey.cancelled': 'パスキーの確認が閉じられたか、時間切れになりました。',
  'passkey.error':
    'パスキーでサインインできませんでした。もう一度試すか、メールのコードを使ってください。',
  'otp.title': 'メールで届いたコードを入力',
  'otp.body':
    '{{email}}に6桁のコードを送信しました。有効期限は5分です。届かない場合は迷惑メールフォルダもご確認ください。',
  'otp.title_sms': 'SMSで届いたコードを入力',
  'otp.body_sms': 'アカウントの電話番号に6桁のコードをSMSで送信しました。',
  'otp.text_instead': '代わりにSMSでコードを受け取る',
  'otp.email_instead': '代わりにメールでコードを受け取る',
  'otp.use_passkey': '代わりにパスキーを使う',
  'phone.title': '電話番号を追加',
  'phone.why': 'SMSで届くコードでサインインできます。',
  'phone.number_label': '電話番号',
  'phone.number_hint': '国番号を含めて入力してください（例：+81 90 1234 5678）。',
  'phone.send': 'SMSでコードを受け取る',
  'phone.code_sent': '{{phone}}に6桁のコードをSMSで送信しました。',
  'phone.verify': '確認',
  'phone.change_number': '別の番号を使う',
  'phone.saved': '電話番号を保存しました。SMSで届くコードでサインインできます。',
  'phone.continue': '続ける',
  'phone.not_now': '今はしない',
  'phone.error': '電話番号を追加できませんでした。もう一度お試しください。',
  'phone.error_code': 'コードが正しくありません。確認してもう一度お試しください。',
  'phone.error_number':
    'この番号にSMSを送信できませんでした。確認してもう一度お試しください。',
  'otp.in_seconds': '{{seconds}}秒後',
  'otp.label': '確認コード',
  'otp.digit_label': '6桁中{{index}}桁目',
  'otp.verify': '確認',
  'otp.verifying': '確認しています…',
  'otp.resend': 'コードを再送信',
  'otp.resent': '新しいコードを送信しました。',
  'otp.error.send': 'コードを送信できませんでした。もう一度お試しください。',
  'otp.error.verify': 'コードが正しくありません。確認して、もう一度お試しください。',
  'otp.error.try_again':
    'サインインできませんでした。しばらくしてからもう一度お試しください。',
  'otp.error.passkey_unknown':
    'そのパスキーは登録されていません。送信したコードを使ってください。',
  'otp.error.passkey':
    'パスキーを使用できませんでした。もう一度お試しいただくか、送信したコードを使ってください。',
  'signup.relay.title': 'Appleがメールアドレスを非公開にしています',
  'signup.relay.body':
    '{{email}} でサインインしようとしています。これはAppleがあなたのアドレスを隠すために作成したアドレスです。ご自身のメールアドレスのアカウントとは別の、新しいDIMOアカウントが作成されます。車両や共有の設定は元のアカウントに残ります。',
  'signup.relay.create': '新しいアカウントを作成',
  'signup.relay.use_email': '自分のメールアドレスを使う',
  'signup.relay.hint':
    'Apple経由でご自身のメールアドレスを共有するには、Appleアカウントの設定でDIMOの「Appleでサインイン」の使用を停止してから、もう一度お試しください。',
  'create.title': 'パスキーを作成',
  'create.body': 'DIMOアカウントには、パスワードの代わりにパスキーでサインインします。',
  'create.benefit_biometric': '指紋、顔認証、または端末のPINでサインイン',
  'create.benefit_nothing_to_remember': '覚えることも入力することもありません',
  'create.benefit_phishing':
    'フィッシングされず、他のサイトで使い回されることもありません',
  'create.cta': 'パスキーを作成',
  'create.creating': 'アカウントを作成しています。少し時間がかかることがあります。',
  'create.error': 'アカウントを作成できませんでした。もう一度お試しください。',
  'create.error_support':
    'このメールアドレスではサインインもアカウントの作成もできません。DIMOサポートにお問い合わせください。',
  'passkey_offer.title': '次回はもっと簡単にサインイン',
  'passkey_offer.body':
    'このデバイスに {{email}} のパスキーを追加しましょう。次回からは、コードの代わりに指紋、顔認証、または端末のPINでサインインできます。',
  'passkey_offer.add': 'パスキーを追加',
  'passkey_offer.adding': 'パスキーを追加しています…',
  'passkey_offer.not_now': '今はしない',
  'passkey_offer.added': 'パスキーを追加しました。',
  'passkey_offer.exists': 'このデバイスには {{email}} のパスキーがすでにあります。',
  'passkey_offer.error':
    'パスキーを追加できませんでした。引き続きメールのコードでサインインできます。',

  'login_done.title': 'サインインしました',
  'app_sign_in.loading': '{{appName}}にサインインしています…',
  'app_sign_in.error.title': '{{appName}}にサインインできませんでした',
  'app_sign_in.error.body': '接続を確認して、もう一度お試しください。',
  'app_sign_in.refused':
    'DIMOはこのアプリへのサインインを許可しませんでした。アプリのサポート窓口にお問い合わせください。',
  'account.signed_in_as': '{{email}}でサインイン中',
  'logout.signing_out': 'サインアウトしています…',

  'email.item': 'メールアドレス',
  'request.about_you': 'あなたについて',
  'request.about_vehicles': '車両について',
  'consent.title': '{{appName}}に進む',
  'consent.optional':
    '{{appName}}がメールアドレスの共有を求めています。共有しなくても続行できます。',
  'consent.required': '{{appName}}を利用するにはメールアドレスの共有が必要です。',
  'consent.share_and_continue': '共有して続行',
  'email.share_title': 'メールアドレスを{{appName}}と共有',
  'email.required': '必須',

  'share.title': '{{appName}}が車両へのアクセスを求めています',
  'share.access_label': '要求されているアクセス',
  'share.also_asks': '新たに「{{list}}」を求めています',
  'share.permissions_hint': '共有しない項目はタップして外せます。',
  'share.details': '詳細',
  'share.details_label': '内容と利用条件を確認',
  'share.vehicles_heading': 'あなたの車両',
  'share.select_all': 'すべて選択',
  'share.select_page': 'このページを選択',
  'share.deselect_all': '選択を解除',
  'share.group.ready': '共有できる車両',
  'share.group.shared': '共有中',
  'share.group.unsupported': '共有できない車両',
  'share.add_vehicle': '車両を追加',
  'share.unsupported.vehicles': '{{appName}}は特定の車両のみを求めています。',
  'share.unsupported.makes': '{{appName}}は{{makes}}の車両のみに対応しています。',
  'share.unsupported.powertrains': '{{appName}}は{{powertrains}}のみに対応しています。',
  'share.unsupported.makes_powertrains':
    '{{appName}}は{{makes}}の{{powertrains}}のみに対応しています。',
  'share.cta.select': '車両を選択',
  'share.cta.share_other': '{{count}}台を共有',
  'share.cta.update_other': '{{count}}台を更新',
  'share.cta.mixed': '{{share}}台を共有・{{update}}台を更新',
  'share.hint.select': '共有する車両を1台以上選んでください。',
  'share.hint.permissions': '共有する項目を1つ以上オンにしてください。',
  'share.hint.not_only_documents':
    '書類だけを共有することはできません。ほかの項目を1つ以上オンにしてください。',
  'share.sharing': '共有しています…',
  'share.keep_open':
    '共有が完了するまで、このウィンドウを閉じないでください。車両1台につき数秒かかります。',
  'share.error.title': '車両を共有できませんでした',
  'share.error.body': '何も共有されていません。接続を確認して、もう一度お試しください。',
  'share.sign_in_error.body':
    '車両は共有済みです。もう一度お試しいただくと、サインインが完了します。',
  'share.load_error.title': '車両を読み込めませんでした',
  'share.load_error.body': '接続を確認して、もう一度お試しください。',
  'share.empty.title': '接続済みの車両はまだありません',
  'share.empty.body': 'DIMOアプリで車両を接続してから、もう一度共有してください。',
  'share.empty.body_connect':
    'Teslaは、Teslaアカウントを使ってここで接続できます。その他の車両はDIMOアプリで接続してください。',
  'share.all_shared.title': 'すべての車両を共有済みです',
  'share.all_shared.body': '新たに共有する車両はありません。各車両は下から管理できます。',
  'store.app_store': 'App Store',
  'store.google_play': 'Google Play',
  'pager.page': '{{page}}ページ目',
  'pager.previous': '前へ',
  'pager.next': '次へ',

  'powertrain.BEV': '電気自動車',
  'powertrain.PHEV': 'プラグインハイブリッド車',
  'powertrain.HEV': 'ハイブリッド車',
  'powertrain.ICE': 'ガソリン車',
  'powertrain.FCEV': '燃料電池車',

  'vehicle.name': '{{year}} {{make}} {{model}}',
  'vehicle.id': 'ID {{id}}',
  'vehicle.not_shared': '未共有',
  'vehicle.shared': '共有中',
  'vehicle.shared_until': '{{date}}まで共有',
  'vehicle.shared_no_end': '無期限で共有中',
  'vehicle.needs_update': '更新が必要',
  'vehicle.adds': '{{list}}を追加',
  'vehicle.removes': '{{list}}を削除',
  'vehicle.unsupported': 'このアプリでは利用できません',
  'vehicle.checking': '共有条件を確認中…',
  'vehicle.manage': '管理',
  'vehicle.manage_label': '{{vehicle}}の共有を管理',
  'chip.new': '新規',
  'chip.updated': '更新済み',
  'chip.stopped': '停止済み',
  'chip.not_updated': '未更新',

  'terms.title': '共有される内容',
  'terms.access': 'アクセス',
  'terms.duration': '共有期間',
  'terms.duration_until':
    '{{date}}にアクセスが終了します。それより前でも、いつでも共有を停止できます。',
  'terms.full': '利用条件の全文',

  'manage.status': '{{appName}}と共有中',
  'manage.until': '{{date}}まで',
  'manage.no_end': '無期限',
  'manage.access_heading': '{{appName}}がアクセスできる情報',
  'manage.update_title': '{{appName}}が追加のアクセスを求めています',
  'manage.update_body':
    '更新すると「{{list}}」が追加されます。その他の内容は変わりません。',
  'manage.update_remove_body':
    '更新すると「{{added}}」が追加され、「{{removed}}」が削除されます。その他の内容は変わりません。',
  'manage.remove_title': '一部のアクセスがオフになっています',
  'manage.remove_body':
    '更新すると「{{list}}」が削除されます。その他の内容は変わりません。',
  'manage.update_note': '更新後は{{date}}まで共有が続きます。',
  'manage.update_note_no_end': '更新後も無期限で共有が続きます。',
  'manage.extend_note': '延長すると、{{date}}まで共有が続きます。',
  'manage.no_end_note': '無期限で共有しています。いつでも共有を停止できます。',
  'manage.extend': '1年延長',
  'manage.update': '権限を更新',
  'manage.stop': '共有を停止',
  'manage.busy.revoke': '停止しています…',
  'manage.busy.extend': '延長しています…',
  'manage.busy.update': '更新しています…',
  'manage.error.title': '共有内容を変更できませんでした',
  'manage.error.body': '何も変更されていません。接続を確認して、もう一度お試しください。',
  // org host 上の車両
  'cars.grantee': 'アクセス先',
  'share.signs_in_to': '同時にサインインするアプリ',
  'cars.abilities': '読み取れる情報',
  'cars.ability.location_precise': '正確な位置',
  'cars.ability.events': '車両イベント',
  'cars.ability.summary': '履歴の概要',
  'cars.ability.relay': 'ノードへのデータ送信',
  'cars.unfinished': '未完了',
  'cars.finish': '完了する',
  'cars.finish_label': '{{vehicle}}を完了する',
  'cars.finish_error': '車両を完了できませんでした',
  'cars.adding': '追加中…',
  'cars.add_error': '車両を追加できませんでした',
  'cars.empty': 'まだ車両がありません。追加すると共有できます。',
  'cars.refused': 'このリクエストは{{name}}を求めていますが、ここでは共有できません。',
  'cars.refused_none': 'このリクエストには共有する内容が指定されていません。',
  'cars.access_heading': 'アクセスできるユーザー',
  'cars.access_none': 'ほかにアクセスできるユーザーはいません。',
  'cars.access_error': 'アクセスできるユーザーを読み込めませんでした',
  'cars.name': '名前',
  'cars.name_required': '名前を入力してください',
  'cars.vin_invalid': '有効なVINではありません',
  'cars.no_match': '一致する車両が見つかりません',
  'cars.more': 'さらに表示',
  'cars.save_error': '車両の名前を保存できませんでした',
  'cars.save_error_body':
    '車両は名前なしで追加されました。もう一度お試しいただくか、戻ってそのままにしてください。',
  'cars.deleted_soft': '削除済み（履歴は保持）',
  'cars.deleted_hard': '削除済み',
  'cars.moved': 'あなたの別のアカウントに移動済み',
  'cars.incoming': '受け取り待ち',
  'cars.sold': '売却済み',
  // Sending a car's data to a node (/connect-node)
  'connect_node.off.title': 'まだご利用いただけません',
  'connect_node.off.body':
    '車両のデータをノードに送信する機能は、まだここでは利用できません。',
  'connect_node.consent':
    '車両のデータを<b>{{host}}</b>に送信します。このノードを運営する会社は、今後、あなたの車両の位置情報、走行、各種の測定値を受け取り、保存できます。あなたが停止するまで、DIMOは送信を続けます。「接続済みノード」でいつでも停止できます。',
  'connect_node.public':
    '<b>この情報は公開されます。</b>この車両が{{host}}を使用していることがDIMOのディレクトリに表示され、停止した後も履歴に残ります。',
  'connect_node.choose': '車両を選択',
  'connect_node.none': 'このアカウントには車両がありません。',
  'connect_node.sending_here': 'すでにここにデータを送信しています',
  'connect_node.sends_to': '{{host}}にデータを送信しています',
  'connect_node.moves': 'この車両は{{host}}へのデータ送信を停止します。',
  'connect_node.action': '送信を開始',
  'connect_node.connecting': '接続しています…',
  'connect_node.keep_open':
    'このウィンドウを閉じないでください。1分ほどかかることがあります。',
  'connect_node.done.title': '接続しました',
  'connect_node.done.body':
    '今後、{{vehicle}}のデータは{{host}}に送信されます。「接続済みノード」でいつでも停止できます。',
  'connect_node.another': '別の車両を接続',
  'connect_node.link.title': 'このリンクは無効です',
  'connect_node.link.body':
    'リンクが新しいものに変更された可能性があります。リンクを受け取った会社に、新しいリンクを依頼してください。',
  'connect_node.load_error': '車両とノードを読み込めませんでした',
  'connect_node.signed_out': 'サインインの有効期限が切れました',
  'connect_node.sign_in_again': 'もう一度サインイン',
  'connect_node.error.sign_in_again':
    'DIMOの送信サービスで車両を接続するには、1時間以内のサインインが必要です。もう一度サインインしてください。選択内容は保持されます。',
  'connect_node.signed_in_again':
    'もう一度サインインしました。内容をもう一度確認してから、「送信を開始」を押してください。',
  'connect_node.error.title': '車両を接続できませんでした',
  'connect_node.error.bad_link':
    'このリンクは使えなくなりました。リンクを受け取った会社に、新しいリンクを依頼してください。',
  'connect_node.error.not_owner': 'この車両は現在、別のアカウントのものです。',
  'connect_node.error.node_full': 'このノードは現在、これ以上車両を受け入れられません。',
  'connect_node.error.account': 'お使いのアカウントでは、まだご利用いただけません。',
  'connect_node.error.unconfirmed.title': '最後の手順を確認できていません',
  'connect_node.error.unconfirmed.body':
    '再試行して完了するか、「接続済みノード」で停止してください。',
  'connect_node.done.soon':
    '{{vehicle}}を{{host}}に接続しました。DIMOは1分以内に送信を開始します。「接続済みノード」でいつでも停止できます。',
  'connect_node.now.sending': 'この車両のデータは{{host}}に送信されています。',
  'connect_node.now.not_sending': '何も送信されていません。',
  'connect_node.now.public': '車両の公開記録には{{host}}が記載されています。',
  'connect_node.now.not_public': '車両の公開記録にはノードが記載されていません。',
  'connect_node.unchecked.sending':
    '車両のデータが送信されているかどうかを確認できませんでした。もう一度試す前に、「接続済みノード」を確認してください。',
  'connect_node.unchecked.public': '車両の公開記録を確認できませんでした。',
  'connect_node.error.too_often':
    '短時間に変更が多すぎました。1分ほど待ってから、もう一度お試しください。',
  'connect_node.error.no_grant':
    'DIMOの送信サービスが、あなたの権限をまだ確認できません。数分後にもう一度お試しください。',
  'connect_node.error.relay_unavailable':
    'DIMOの送信サービスは現在確認を行えません。1分ほど待ってから、もう一度お試しください。',
  'connect_node.error.changed':
    'このページを開いた後に、車両の接続が変わりました。内容をもう一度確認してから、お試しください。',
  'connect_node.error.stopped': 'その間に、別のタブまたは別のデバイスで停止されました。',
  'connect_node.error.other_account':
    'この車両は、あなたの別のアカウントまたはツールからすでに接続されています。そちらで停止するか、「接続済みノード」で削除してください。',
  'connect_node.error.busy':
    '別のタブでこの車両の接続または停止を行っています。そちらを完了するか閉じてから、もう一度お試しください。',
  'connect_node.error.unsupported':
    'このブラウザは古いため、車両を安全に接続できません。更新するか、別のブラウザをお使いください。',
  'connected_nodes.title': '接続済みノード',
  'connected_nodes.intro': '車両のデータの送信先を確認し、送信を停止できます。',
  'connected_nodes.empty': 'ノードにデータを送信している車両はありません。',
  'connected_nodes.sending': '送信中',
  'connected_nodes.starting': '開始待ち',
  'connected_nodes.soon': '接続済みです。DIMOは1分以内に送信を開始します。',
  'connected_nodes.not_sending': '送信していません',
  'connected_nodes.last_sent': '最終送信：{{date}}',
  'connected_nodes.never_sent': 'まだ何も送信されていません',
  'connected_nodes.unfinished': '接続が完了していません。何も送信されていません。',
  'connected_nodes.elsewhere':
    '何も送信されていません。車両の公開記録には、代わりに{{host}}が記載されています。',
  'connected_nodes.owner_changed': '車両の所有者が変わりました。',
  'connected_nodes.no_grant': 'DIMOには、送信するための権限がなくなりました。',
  'connected_nodes.node_gone': 'このノードはなくなりました。',
  'connected_nodes.vehicle_deleted': '車両は削除されました。',
  'connected_nodes.still_public':
    '何も送信されていません。車両の公開記録には、まだ{{host}}が記載されています。',
  'connected_nodes.something_left':
    '何も送信されておらず、車両の公開記録にはノードが記載されていません。DIMOに与えた送信の権限は、まだ残っている可能性があります。',
  'connected_nodes.unknown_node': 'なくなったノード',
  'connected_nodes.stop': '送信を停止',
  'connected_nodes.stop_label': '{{vehicle}}のデータ送信を停止',
  'connected_nodes.remove': '削除',
  'connected_nodes.remove_label': '{{vehicle}}の残りを削除',
  'connected_nodes.confirm.title': '{{vehicle}}のデータ送信を停止しますか？',
  'connected_nodes.confirm.body':
    '新しいデータの送信は1分以内に停止します。送信済みのデータは、このページで「{{action}}」を選択するまで{{host}}に残ります。DIMOアプリで車両を削除しても、そこからは消去されません。',
  'connected_nodes.confirm.keep': '送信を続ける',
  'connected_nodes.stopped.title': '送信を停止しました',
  'connected_nodes.stopped.body': '{{host}}は{{vehicle}}の新しいデータを受け取りません。',
  'connected_nodes.left.title': '送信は停止しましたが、一部が残っています',
  'connected_nodes.left.body':
    '{{vehicle}}の次の項目を削除できませんでした。もう一度お試しください。',
  'connected_nodes.left.link': 'DIMOにある接続の記録',
  'connected_nodes.left.address': '{{host}}が記載されている車両の公開記録',
  'connected_nodes.left.grant': 'DIMOに与えた送信の権限',
  'connected_nodes.failed.title': '送信を停止できませんでした',
  'connected_nodes.failed.body':
    '{{vehicle}}のデータはまだ{{host}}に送信されています。接続を確認して、もう一度お試しください。',
  'connected_nodes.removing': '残りを削除しています…',
  'connected_nodes.unchecked.title': '送信が停止したかどうかを確認できませんでした',
  'connected_nodes.unchecked.body':
    'DIMOの送信サービスから応答がありませんでした。1分ほど待ってから、もう一度お試しください。',
  'connected_nodes.unchecked.records':
    '一部の車両の公開記録を確認できませんでした。後でこのページをもう一度開いてください。',
  'connected_nodes.sent_before':
    '{{host}}に受信済みのデータが残っている可能性があります。',
  'connected_nodes.find': '別のブラウザで接続した車両を探す',
  'connected_nodes.find.none': 'ノードにデータを送信した車両はほかにありません。',
  'erase_sent.action': '送信済みデータを消去',
  'erase_sent.title': '{{vehicle}}の送信済みデータを消去',
  'erase_sent.goes':
    'この車両がDIMOを通じてデータを送信したすべてのノードで、受信済みのデータが数日以内に消去されます。今後は、あなたを含め誰もそこでデータを読み取れません。そこでの読み取りを許可したアプリはアクセスできなくなり、送信も停止します。',
  'erase_sent.stays':
    '車両とそのデータはDIMOアプリに残ります。DIMO自身がアプリとAPIで保持しているこの車両のデータには影響せず、そこで共有したアプリは引き続きアクセスできます。すでにノードからコピーされたデータは消去されません。また、車両が使用したノードはDIMOのディレクトリに引き続き表示されます。',
  'erase_sent.note':
    'この操作は元に戻せません。後で車両を再接続した場合は、データが空の状態から始まります。',
  'erase_sent.confirm.title': '{{vehicle}}の送信済みデータを消去しますか？',
  'erase_sent.confirm.body':
    'この車両がデータを送信したすべてのノードで、受信済みのデータが消去されます。車両と、DIMO自身が保持しているこの車両のデータはDIMOアプリに残ります。この操作は元に戻せません。',
  'erase_sent.confirm.keep': 'データを残す',
  'erase_sent.erasing': '消去しています…',
  'erase_sent.done.title': '送信済みデータを消去しています',
  'erase_sent.done.body':
    'ノードがこの車両から受信したデータは、もう誰も読み取れません。データは数日以内にノードから消去されます。車両と、DIMO自身が保持しているこの車両のデータはDIMOアプリに残り、そこで共有したアプリは引き続きアクセスできます。再接続した場合は、データが空の状態から始まります。',
  'erase_sent.already.title': 'すでに消去されています',
  'erase_sent.already.body':
    'ノードがこの車両から受信したデータは、もう誰も読み取れません。',
  'erase_sent.already.kept':
    '以前に、またはたった今別のタブで削除されています。そのとき履歴を残した場合、後から変更することはできません。',
  'erase_sent.ended.title': 'ここでは消去できません',
  'erase_sent.ended.body':
    'この車両は別のアカウントまたはツールから接続されているか、売却されています。何も消去されていません。',
  'erase_sent.incomplete.title': '消去はまだ確認されていません',
  'erase_sent.incomplete.body':
    '消去は送信されましたが、確認できていません。データの消去がすでに始まっている可能性があります。再試行して完了してください。',
  'erase_sent.stale.body':
    'このリクエストは適用されませんでした。最初からやり直して、車両を確認してください。',
  'erase_sent.clock.body':
    '何も消去されていません。もう一度お試しください。繰り返し発生する場合は、デバイスの日付と時刻が自動設定になっているか確認してください。',
  'erase_sent.error.title': 'データを消去できませんでした',
  'erase_sent.error.body':
    '何も消去されていません。接続を確認して、もう一度お試しください。',
  'erase_sent.cancelled': 'キャンセルしました。何も消去されていません。',
  // Deleting a car on the org host
  'car_delete.action': '車両を削除',
  'car_delete.title': '{{vehicle}}を削除',
  'car_delete.choose': 'データの扱いを選んでください。',
  'car_delete.soft.title': '共有したアプリの履歴を残す',
  'car_delete.soft.body':
    'この車両を共有したアプリは、削除時点までのデータを引き続き利用できます。リアルタイムのアクセスは停止します。',
  'car_delete.hard.title': 'すべて削除',
  'car_delete.hard.body':
    'あなたが所有していた期間のこの車両のデータに、すべてのアプリとあなた自身がアクセスできなくなり、保存されたデータは消去されます。車両がDIMOアプリにもある場合、DIMOがそこで保持しているデータには影響せず、そこで共有したアプリは引き続きアクセスできます。',
  'car_delete.note':
    'あなたが所有する前のデータには影響しません。削除は元に戻せません。また、履歴を残して削除した後で、すべて削除に変更することはできません。',
  'car_delete.prior_eras':
    'この車両の以前の所有期間（キーの変更前や、買い戻す前など）のデータは消去されません。',
  'car_delete.prior_eras_unknown':
    'この車両の以前の所有期間（キーの変更前や、買い戻す前など）のデータがあるかどうかを確認できませんでした。ある場合、そのデータは消去されません。',
  'car_delete.checking': '確認しています…',
  'car_delete.check_error': 'この車両を確認できませんでした',
  'car_delete.confirm.title': '{{vehicle}}を削除しますか？',
  'car_delete.confirm.body': '「{{choice}}」を選択しました。この操作は元に戻せません。',
  'car_delete.confirm.keep': '車両を残す',
  'car_delete.deleting': '削除しています…',
  'car_delete.done.title': '車両を削除しました',
  'car_delete.done.soft':
    '共有したアプリは、現時点までの履歴を引き続き利用できます。リアルタイムのアクセスは停止しました。',
  'car_delete.done.hard':
    'あなたが所有していた期間のデータには誰もアクセスできません。保存されたデータは消去されます。車両がDIMOアプリにもある場合、DIMOがそこで保持しているデータには影響せず、そこで共有したアプリは引き続きアクセスできます。',
  'car_delete.done_action': '完了',
  'car_delete.already.title': 'この車両はすでに削除されています',
  'car_delete.already.soft': '共有したアプリの履歴を残して削除されました。',
  'car_delete.already.hard':
    'あなたが所有していた期間のデータはすべて削除されました。車両がDIMOアプリにもある場合、DIMOがそこで保持しているデータには影響せず、そこで共有したアプリは引き続きアクセスできます。',
  'car_delete.not_controlled.title': 'この車両はここでは削除できません',
  'car_delete.not_controlled.body':
    'この車両はすでにあなたのものではありません。売却または譲渡されています。',
  'car_delete.incomplete.title': '削除はまだ確認されていません',
  'car_delete.incomplete.body':
    '削除は送信されましたが、確認できていません。車両はすでに削除されている可能性があります。再試行して完了してください。',
  'car_delete.stale.title': '削除中に車両の状態が変わりました',
  'car_delete.stale.body':
    'この削除は適用されませんでした。続行して、車両をもう一度確認してください。',
  'car_delete.clock.title': 'サーバーと時刻を合わせられませんでした',
  'car_delete.clock.body':
    '何も削除されていません。もう一度お試しください。繰り返し発生する場合は、デバイスの日付と時刻が自動設定になっているか確認してください。',
  'car_delete.error.title': '車両を削除できませんでした',
  'car_delete.error.body':
    '何も削除されていません。接続を確認して、もう一度お試しください。',
  'car_delete.not_now': '今はしない',
  'car_delete.custody_missing.title': 'この車両のキーがあなたのアカウントにありません',
  'car_delete.custody_missing.body':
    '売却されたか、キーが別のアカウントに移された可能性があります。何も削除されていません。',
  'car_delete.unknown.title': 'この車両があなたのアカウントに見つかりませんでした',
  'car_delete.unknown.body': '何も削除されていません。',
  'car_delete.cancelled': 'キャンセルしました。何も削除されていません。',
  'stop.title': 'この車両の共有を停止しますか？',
  'stop.body':
    '{{appName}}は{{vehicle}}にアクセスできなくなります。いつでも再び共有できます。',
  'stop.confirm': '共有を停止',
  'stop.keep': '共有を続ける',

  'success.shared_title_other': '{{count}}台の車両を{{appName}}と共有しました',
  'success.shared_body_other': '{{appName}}は{{date}}までアクセスできます。',
  'success.shared_body_no_end_other':
    '共有を停止するまで、{{appName}}はアクセスできます。',
  'success.updated_title_other': '{{count}}台の共有内容を更新しました',
  'success.updated_body': '{{appName}}は求めていたアクセスを利用できるようになりました。',
  'success.extended_title': '共有を延長しました',
  'success.extended_body': '{{vehicle}}は{{date}}まで{{appName}}と共有されます。',
  'success.stopped_title': '共有を停止しました',
  'success.stopped_body': '{{appName}}は{{vehicle}}にアクセスできなくなりました。',
  'success.skipped_title_other': '{{count}}台は更新されませんでした',
  'success.skipped_body_other':
    '以前の内容のまま共有されています。後から車両の一覧で更新できます。',
  'docs.title': '{{appName}}が書類へのアクセスを求めています',
  'docs.allow': 'アクセスを許可',
  'docs.error.title': '書類を共有できませんでした',
  'docs.error.body': '何も共有されていません。接続を確認して、もう一度お試しください。',
  'success.docs_title': '書類を{{appName}}と共有しました',
  'success.docs_body': '{{appName}}は{{date}}まで運転者の書類を確認できます。',
  'success.docs_body_no_end':
    '共有を停止するまで、{{appName}}は運転者の書類を確認できます。',
  'insurance.title': '保険の書類を追加',
  'insurance.body':
    '保険会社から、保険証明書や保険証券などの書類を直接インポートできます。',
  'insurance.import': '保険会社からインポート',
  'insurance.importing.title': '保険の書類をインポートしています…',
  'insurance.importing.body': '通常は1分以内に完了します。',
  'insurance.importing.slow':
    '通常より時間がかかっています。このまま続行できます。保険会社から書類が届きしだい、DIMOのグローブボックスに追加されます。',
  'insurance.allow_hint': '保険の書類のインポートが完了すると、アクセスを許可できます。',
  'insurance.imported.title': '保険の書類を追加しました',
  'insurance.imported.body_other':
    '{{count}}件の書類がDIMOのグローブボックスに追加され、共有できるようになりました。',
  'insurance.none.title': '自動車保険が見つかりません',
  'insurance.none.body':
    'その保険会社では自動車保険の契約が見つかりませんでした。別の保険会社のアカウントでお試しください。',
  'insurance.done': '完了',
  'insurance.unavailable': '現在、保険のインポートは利用できません。',
  'insurance.error.not_authenticated':
    '入力された情報では保険会社にサインインできませんでした。もう一度お試しください。',
  'insurance.error.insufficient_credentials':
    '保険会社へのサインインには追加の情報が必要です。もう一度お試しください。',
  'insurance.error.identity_verification':
    '保険会社での本人確認が完了しませんでした。もう一度お試しください。',
  'insurance.error.provider':
    '現在、保険会社から応答がありません。しばらくしてからもう一度お試しください。',
  'insurance.error.connect':
    '保険会社との接続中に問題が発生しました。もう一度お試しください。',
  'insurance.error.import_failed': '保険の書類をインポートできませんでした。',
  'insurance.error.reconnect':
    '保険会社へのサインインがもう一度必要です。「保険会社からインポート」から再接続してください。',
  'insurance.error.session_expired':
    'DIMOのセッションの有効期限が切れました。インポートを完了するには、もう一度サインインしてください。',
  'insurance.error.unreachable':
    'DIMOに接続できなかったため、書類をインポートできませんでした。もう一度お試しください。',
  'insurance.error.not_available': '現在、保険のインポートはご利用いただけません。',
  'tx.title': 'トランザクションの承認',
  'tx.warning_title': '{{appName}}を信頼できる場合のみ承認してください',
  'tx.warning_body':
    '{{host}}が、DIMOアカウントで標準外のトランザクションに署名するよう求めています。',
  'tx.function': '関数',
  'tx.parameters': 'パラメーター',
  'tx.none': 'なし',
  'tx.address': 'コントラクト',
  'tx.value': '値',
  'tx.approve': '承認',
  'tx.approving': '承認しています…',
  'tx.reject': '拒否',
  'tx.error': 'トランザクションを完了できませんでした。もう一度お試しください。',
  'tx.done_title': 'トランザクションが完了しました',
  'tx.done_body': '処理が完了し、{{appName}}に詳細が送信されました。',
  'tx.view': 'トランザクションを表示',
  'tx.missing.title': 'トランザクションは完了していません',
  'tx.missing.body':
    '表示するトランザクションがありません。処理されなかった可能性があります。',
  'sign.title': 'メッセージへの署名',
  'sign.warning_title': '{{appName}}を信頼できる場合のみ署名してください',
  'sign.warning_body':
    '{{host}}がメッセージへの署名を求めています。署名は、このDIMOアカウントの所有者であることの証明になります。',
  'sign.message': 'メッセージ',
  'sign.hash': 'ハッシュ',
  'sign.show_full': 'メッセージ全体を表示',
  'sign.show_less': '折りたたむ',
  'sign.sign': '署名',
  'sign.signing': '署名しています…',
  'sign.error': 'メッセージに署名できませんでした。もう一度お試しください。',
  'sign.done_title': 'メッセージに署名しました',
  'sign.done_body': '{{appName}}に署名が送信されました。',
  'sign.copy': '署名をコピー',
  'sign.copied': 'コピーしました',
  'sign.missing.title': 'メッセージは署名されていません',
  'sign.missing.body': '表示する署名がありません。署名されなかった可能性があります。',
  'cancelled.title': 'リクエストをキャンセルしました',
  'cancelled.body': '何も共有・署名されていません。',

  'license.title': '開発者ライセンス',
  'license.subtitle': '{{appName}}のAPIアクセスを設定しています',
  'license.step.mint': '開発者ライセンスの発行',
  'license.step.register': 'APIキーとリダイレクトURIの登録',
  'license.status.starting': '開発者ライセンスを設定しています…',
  'license.status.minting': 'ステップ1/2：開発者ライセンスを発行しています…',
  'license.status.registering': 'ステップ2/2：APIキーとリダイレクトURIを登録しています…',
  'license.status.generating': 'APIキーを生成しています…',
  'license.status.done': '完了',
  'license.existing.subtitle': 'すでに開発者ライセンスをお持ちです',
  'license.existing.body':
    '{{host}}がAPIアクセスを求めています。このアカウントにはすでに開発者ライセンス（{{clientId}}）があります。そのAPIキーをお持ちですか？',
  'license.existing.redirect':
    'どちらを選んでも、{{uri}}がリダイレクト先として追加されます。',
  'license.confirm.subtitle': '{{host}}がAPIアクセスを求めています',
  'license.confirm.key':
    '続行すると、このアカウントに開発者ライセンスが作成され、{{host}}がそのAPIキーを受け取ります。',
  'license.confirm.new_key':
    '続行すると、{{host}}がライセンス「{{license}}」の新しいAPIキーを受け取ります。',
  'license.confirm.redirect': 'あわせて{{uri}}がリダイレクト先として追加されます。',
  'license.confirm.warning':
    'APIキーがあると、{{host}}はこのライセンスとして動作でき、共有されたデータも読み取れます。{{host}}を信頼できる場合のみ続行してください。',
  'license.not_owner': 'この開発者ライセンスはあなたのアカウントのものではありません。',
  'license.no_redirect_uri': 'APIキーの送信先がアプリから指定されていません。',
  'license.existing.has_key': 'はい、APIキーを持っています',
  'license.existing.new_key': 'いいえ、新しいAPIキーを生成します',
  'license.error': '開発者ライセンスの設定を完了できませんでした。',

  'add.title': '車両を追加',
  'add.tesla': 'Teslaを接続',
  'add.tesla_body': 'Teslaアカウントでサインインします。アダプターは不要です。',
  'add.other': 'ほかの車両',
  'add.tabs_label': '車両の指定方法',
  'add.tab.make_model': 'メーカー・車種・年式',
  'add.tab.vin': 'VIN',
  'add.country': '車両がある国',
  'add.vin': 'VIN（車台番号）',
  'add.vin_placeholder': '1N6AD0EVXCC459517',
  'add.check': '対応状況を確認',
  'compat.checking': '対応状況を確認しています…',
  'compat.supported': '{{vehicle}}は対応しています',
  'compat.unsupported_generic': 'この車両は対応していません',
  'compat.supported_body': '次に車両を接続すると、{{appName}}と共有できます。',
  'compat.unsupported_body':
    'DIMOはまだこの車両に接続できません。別の車両をお試しください。',
  'compat.add': 'この車両を追加',
  'compat.try_another': '別の車両を試す',
  'device.title': '{{vehicle}}を接続',
  'device.body':
    'この車両を{{appName}}に接続するには、DIMOアダプターが必要です。アダプターの設定はDIMOモバイルアプリで行います。',
  'device.image_alt': 'DIMOアダプター',
  'device.open_app': 'DIMOアプリを開く',
  'device.shop': 'アダプターを購入',
  'device.later': 'あとで',

  // Connecting a Tesla
  'tesla.sign_in.title': 'Teslaを接続',
  'tesla.sign_in.body':
    'Teslaにサインインして、DIMOによる車両データの読み取りを許可してください。{{appName}}に何を共有するかは、接続後に選べます。',
  'tesla.sign_in.asks': 'Teslaで許可を求められる項目',
  'tesla.perm.info': '車両情報',
  'tesla.perm.location': '車両の位置情報',
  'tesla.perm.profile': 'プロフィール',
  'tesla.perm.commands': '車両コマンド',
  'tesla.perm.charging': '充電の管理',
  'tesla.required': '必須',
  'tesla.recommended': '推奨',
  'tesla.perm.optional_note':
    '推奨の項目は許可しなくてもかまいません。車両コマンドと充電の管理を許可すると、DIMOと、操作の権限を共有したアプリが、ロック解除や充電の開始などを行えるようになります。',
  'tesla.authorize.cta': 'Teslaに進む',
  'tesla.price':
    'Teslaのデータを利用するには、車両ごとにDIMOのプランが必要です。月額{{price}}で、DIMOに初めて接続する車両は最初の{{days}}日間が無料です。プランは車両の接続後に開始します。チリまたは日本にお住まいの場合、プランは不要です。',
  'tesla.price_unknown':
    'Teslaのデータを利用するにはDIMOのプランが必要です。料金はお支払いの前に表示されます。',
  'tesla.notice.refused': 'Teslaへのサインインが完了しませんでした。変更はありません。',
  'tesla.notice.missing_scopes':
    'DIMOには車両情報と車両の位置情報が必要です。Teslaの画面で両方を許可してください。',
  'tesla.notice.code_used':
    'このTeslaのサインインは使用済みか、期限切れです。もう一度Teslaにサインインしてください。',
  'tesla.notice.login_again':
    'Teslaのサインインの期限が切れました。もう一度サインインすると、ここから続けられます。',
  'tesla.notice.other_account':
    '{{vehicle}}はそのTeslaアカウントにありません。車両が登録されているアカウントでサインインしてください。',
  'tesla.cars.title': 'Teslaを選択',
  'tesla.cars.body': 'まず1台を接続します。ほかの車両は後から追加できます。',
  'tesla.cars.vin': 'VINの末尾{{end}}',
  'tesla.cars.new': '接続できます',
  'tesla.cars.disconnected': '接続解除済み',
  'tesla.cars.connected': '接続済み',
  'tesla.cars.elsewhere':
    '別のDIMOアカウントで接続されていますが、こちらでも接続できます',
  'tesla.cars.connect': 'この車両を接続',
  'tesla.cars.hint': '接続する車両を選んでください。',
  'tesla.cars.none.title': 'このTeslaアカウントには車両がありません',
  'tesla.cars.none.body': '車両が登録されているTeslaアカウントでサインインしてください。',
  'tesla.other_account': '別のTeslaアカウントを使う',
  'tesla.to_vehicles': '車両の一覧に戻る',
  'tesla.go_on': 'データなしで続ける',
  'tesla.key.title': 'DIMOのバーチャルキーを追加',
  'tesla.key.body':
    '車両は、バーチャルキーを追加したアプリにのみデータを送信します。Teslaアプリで追加してから、この画面に戻ってください。Teslaアプリからいつでも削除できます。',
  'tesla.key.cta': 'Teslaアプリを開く',
  'tesla.key.phone':
    'この端末にTeslaアプリがない場合は、スマートフォンで次のページを開いてください。<url>{{url}}</url>',
  'tesla.toggle.title': '車両からのデータ送信を許可',
  'tesla.toggle.body':
    '車両の画面で「安全」を開き、「サードパーティアプリのデータストリーミングを許可」をオンにしてから、もう一度確認してください。',
  'tesla.firmware.title': '車両のソフトウェアを更新',
  'tesla.firmware.body':
    'データを送信するには、ソフトウェアのバージョン2025.20以降が必要です。車両の画面の「コントロール」>「ソフトウェア」で更新をインストールしてから、もう一度確認してください。',
  'tesla.check_again': 'もう一度確認',
  'tesla.unchanged': 'まだ車両に反映されていません。1分ほどかかることがあります。',
  'tesla.later': 'あとで設定する',
  'tesla.later_note':
    'あとで設定する場合も、車両は今DIMOに接続されます。ただし、設定が完了するまでデータは送信されず、{{appName}}にも届きません。DIMOアプリで完了するか、ここでもう一度車両を選んでください。',
  'tesla.plan.title': 'DIMOのプランを開始',
  'tesla.plan.body':
    '{{vehicle}}が接続されましたが、プランがないとデータは送信されません。プランを開始しない場合、{{appName}}はこの車両のデータを受け取れません。',
  'tesla.plan.trial_other': '{{count}}日間無料、その後は月額{{price}}（この車両1台分）',
  'tesla.plan.no_trial': '月額{{price}}（この車両1台分）',
  'tesla.plan.not_needed': 'お住まいの国ではプランは不要です。',
  'tesla.plan.country': 'お住まいの国',
  'tesla.plan.country_hint':
    '続けるには、お住まいの国を選んでください。国によってはプランが不要です。',
  'tesla.plan.stripe_trial_other':
    'Stripeの安全なページでカードを登録します。今日のお支払いはありません。{{count}}日後から、解約するまで毎月{{price}}（税がかかる場合は別途）が請求されます。',
  'tesla.plan.stripe_pay':
    'お支払いはStripeの安全なページで行います。今日から解約するまで毎月請求されます。税がかかる場合は、そのページで加算されます。',
  'tesla.plan.cancel': 'account.dimo.orgでいつでも解約できます。',
  'tesla.plan.running':
    'この車両のプランは手続き済みのため、再度のお支払いは不要です。ここで中断しても、解約するまでプランは続きます。',
  'tesla.plan.start_trial': '無料トライアルを開始',
  'tesla.plan.pay': 'お支払いに進む',
  'tesla.plan.not_now': '今はしない',
  'tesla.plan.cancelled': 'プランは開始されていません',
  'tesla.plan.not_charged': '料金は発生していません。',
  'tesla.unconfirmed.title': 'プランはまだ確認できていません',
  'tesla.unconfirmed.body':
    'お支払いページの手続きは完了しましたが、確認がまだ届いていません。1分ほどしてからもう一度確認してください。二重に請求されることはありません。',
  'tesla.working.cars': 'Teslaから車両を取得しています…',
  'tesla.working.checking': '車両を確認しています…',
  'tesla.working.creating': '車両を接続しています…',
  'tesla.working.finishing': 'もうすぐ完了します…',
  'tesla.working.plan': 'プランを確認しています…',
  'tesla.working.confirming': 'プランの開始を確認しています…',
  'tesla.working.starting': '車両データの取得を開始しています…',
  'tesla.working.keep_open':
    '数分かかることがあります。この画面を開いたままにしてください。',
  'tesla.failed.connect_title': 'Teslaを接続できませんでした',
  'tesla.failed.data_title': '車両データの取得を開始できませんでした',
  'tesla.failed.slow_title': 'Teslaを接続しています',
  'tesla.failed.still_connected':
    '{{vehicle}}は接続されたままです。データだけがまだ取得できていません。',
  'tesla.failed.network':
    'DIMOから応答がありませんでした。接続を確認して、もう一度お試しください。接続に問題がない場合は、数分後にお試しください。',
  'tesla.failed.tesla_down':
    '現在Teslaから応答がありません。数分後にもう一度お試しください。',
  'tesla.failed.unsupported': 'このTeslaアカウントの車両は、まだDIMOで読み取れません。',
  'tesla.failed.not_connectable':
    'この車両は現在接続できません。数分後にもう一度お試しください。',
  'tesla.failed.too_many_apps':
    'この車両のデータを利用しているアプリが多すぎます。Teslaアカウントで1つ削除してから、もう一度お試しください。',
  'tesla.failed.mint_failed':
    '車両は接続されませんでした。料金は発生していません。もう一度お試しいただいても問題ありません。',
  'tesla.failed.mint_slow':
    '通常より時間がかかっていますが、まだ完了する可能性があります。「もう一度確認」を押すと、現在の状況を確認できます。',
  'tesla.failed.confirm': '本人確認が必要です。もう一度お試しください。',
  'tesla.failed.unknown': 'DIMO側で問題が発生しました。数分後にもう一度お試しください。',
  'tesla.connected.title': '{{vehicle}}が接続されました',
  'tesla.connected.data': 'データが届くまで数分かかることがあります。',
  'tesla.connected.no_data':
    'まだデータは送信されていません。DIMOアプリで設定を完了するか、ここでもう一度追加するまで、{{appName}}にデータは届きません。',

  'app.powered_by': 'Powered by DIMO',

  'contract.intro':
    'この契約は、DIMOプラットフォーム上の特定のデータへのアクセスと操作機能を許可するものです。',
  'contract.agreeing': '同意する内容は次のとおりです。',
  'contract.summary': '契約の概要：',
  'contract.grantor': '- 付与者：{{email}}（権限を与える側）',
  'contract.grantee': '- 被付与者：{{appName}}（権限を受け取る側）',
  'contract.permissions': '付与される権限：{{permissions}}',
  'contract.files': '要求されるファイル：{{files}}',
  'contract.files_none': 'なし',
  'contract.effective': '発効日：{{date}}',
  'contract.expiration': '有効期限：{{date}}',
  'contract.details': '詳細：',
  'contract.details_access':
    '- この許可により、被付与者は上記で指定された車両データと操作機能にアクセスできます。',
  'contract.details_template':
    '- DIMOプラットフォームが作成した契約テンプレート（バージョン1.0）です。',
  'contract.outro':
    '署名することで、両当事者はこれらの条件と指定されたアクセス範囲に同意します。',
  'contract.attachment': 'ポリシーの添付資料',
  'contract.courtesy': 'これは英語の原文の参考訳です。',
  'contract.original_note': 'これは英語の原文です。',
  'contract.view_original': '英語で表示',
  'contract.view_translation': '日本語で表示',
  'contract.permission.GetNonLocationHistory':
    '車両データ：燃料残量や走行距離など、位置情報以外の車両データ。',
  'contract.permission.ExecuteCommands':
    'コマンド：ロックやロック解除など、車両にコマンドを送信する機能。',
  'contract.permission.GetCurrentLocation': '現在地：車両の現在の位置へのアクセス。',
  'contract.permission.GetLocationHistory':
    '位置情報の履歴：車両のすべての位置情報の履歴へのアクセス。',
  'contract.permission.GetVINCredential':
    '証明情報：保険や整備記録など、保存されている証明情報や証明書へのアクセス。',
  'contract.permission.GetLiveData':
    'ストリーム：リアルタイムのデータストリームへのアクセス。',
  'contract.permission.GetRawData': '生データ：未加工のペイロードデータへのアクセス。',
  'contract.permission.GetApproximateLocation':
    'おおよその位置：車両のおおよその位置へのアクセス。',

  'apps.title': '連携中のアプリ',
  'apps.subtitle':
    'DIMOのデータを利用できるアプリと、このブラウザでサインインしているアプリです。',
  'apps.section_data': 'データにアクセスできるアプリ',
  'apps.section_browser': 'このブラウザでサインイン中',
  'apps.vehicles_other': '{{count}}台の車両',
  'apps.documents': 'あなたの書類',
  'apps.until': '{{date}}まで',
  'apps.stop': '共有を停止',
  'apps.stopping': '停止しています…',
  'apps.keep': '共有を続ける',
  'apps.stop_title': '{{appName}}との共有を停止しますか？',
  'apps.stop_body':
    '{{appName}}は今後アクセスできなくなります。すでに取得したデータはそのまま残ります。',
  'apps.sign_out_here': 'ここでサインアウト',
  'apps.sign_out_note':
    'このブラウザのDIMOログインから{{appName}}をサインアウトします。アプリ自体は、そのセッションが終わるまでサインインしたままの場合があります。',
  'apps.unknown_app': 'アカウント {{address}}',
  'apps.empty': 'データにアクセスできるアプリはありません。',
  'apps.embedded': 'このページは別のウィンドウで開いてください。',
  'apps.error.load': 'アプリを読み込めませんでした。もう一度お試しください。',
  'apps.error.stop':
    '{{appName}}との共有を停止できませんでした。一覧を確認して、もう一度お試しください。',
  'apps.stop_waiting': '共有を停止しています…1分ほどかかる場合があります。',
  'apps.stop_slow': '通常より時間がかかっています。数分後にもう一度ご確認ください。',
  'apps.check_again': 'もう一度確認',

  // A step that signs, embedded (frameGuard)
  'frame.own_window.title': '新しいウィンドウで続行',
  'frame.own_window.message':
    '安全のため、この手順は他のサイト内では実行できません。新しいウィンドウで開いて続けてください。',
  'frame.own_window.message_app':
    '安全のため、この手順は他のサイト内では実行できません。アプリに戻り、新しいウィンドウで開いてください。',
  'frame.own_window.open': '新しいウィンドウで開く',
};

export default ja;
