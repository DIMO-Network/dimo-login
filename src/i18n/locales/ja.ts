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
  'cars.ability.summary': '車両の概要',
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
  'cars.sold': '売却済み',
  'cars.moved': '移動済み',
  'cars.incoming': '受け取り待ち',
  // Deleting a car on the org host
  'car_delete.action': '車両を削除',
  'car_delete.title': '{{vehicle}}を削除',
  'car_delete.choose': 'データの扱いを選んでください。',
  'car_delete.soft.title': '共有したアプリの履歴を残す',
  'car_delete.soft.body':
    'この車両を共有したアプリは、削除時点までのデータを引き続き利用できます。リアルタイムのアクセスは停止します。',
  'car_delete.hard.title': 'すべて削除',
  'car_delete.hard.body':
    'あなたが所有していた期間のこの車両のデータに、すべてのアプリとあなた自身がアクセスできなくなり、保存されたデータは消去されます。',
  'car_delete.note':
    '削除は元に戻せません。また、履歴を残して削除した後で、すべて削除に変更することはできません。',
  'car_delete.before_you': 'あなたが所有する前のデータには影響しません。',
  'car_delete.prior_eras_erased':
    'この車両の以前の期間のデータも消去されます。あなたのアカウントでキーを変更する前のデータや、売却時に削除を許可した以前の所有者のデータです。',
  'car_delete.prior_eras':
    'この車両の以前の所有期間（売却して買い戻す前）のデータは消去されません。',
  'car_delete.prior_eras_unknown':
    'この車両の以前の所有期間（売却して買い戻す前）のデータがあるかどうかを確認できませんでした。ある場合、そのデータは消去されません。',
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
    'あなたが所有していた期間のデータには誰もアクセスできません。保存されたデータは消去されます。',
  'car_delete.done_action': '完了',
  'car_delete.already.title': 'この車両はすでに削除されています',
  'car_delete.already.soft': '共有したアプリの履歴を残して削除されました。',
  'car_delete.already.hard': 'あなたが所有していた期間のデータはすべて削除されました。',
  'car_delete.not_controlled.title': 'この車両はここでは削除できません',
  'car_delete.not_controlled.body':
    'この車両はすでにあなたのものではありません。売却、移動、または譲渡されています。',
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
  // Shared by the car change screens
  'cars.active': '有効',
  'cars.receive': '車両を受け取る',
  'cars.done': '完了',
  'cars.copy_code': 'コードをコピー',
  'cars.copied': 'コピーしました',
  'cars.copy_failed': 'コピーできませんでした。コードを選択してコピーしてください。',
  'cars.not_now': '今はしない',
  'cars.ended.not_controlled':
    'この車両はすでにあなたのものではありません。売却、移動、または譲渡されています。',
  'cars.ended.deleted': '削除されています。',
  'cars.ended.custody_missing':
    'この車両のキーがあなたのアカウントにありません。売却されたか、キーが別のアカウントに移された可能性があります。',
  'cars.ended.unknown': 'あなたのアカウントにありません。',
  // Moving a car to another account of the person's
  'car_move.action': '自分の別のアカウントに移動',
  'car_move.title': '{{vehicle}}を移動',
  'car_move.sign_in':
    '移動先のアカウントにサインインしてください。ここでのサインインはそのまま続きます。',
  'car_move.email': '別のアカウントのメールアドレス',
  'car_move.send_code': 'コードを送信',
  'car_move.sending': '送信しています…',
  'car_move.code_sent': '{{email}}に6桁のコードを送信しました。',
  'car_move.sign_in_action': 'サインイン',
  'car_move.signing_in': 'サインインしています…',
  'car_move.same_account.title': 'それは現在サインインしているアカウントです',
  'car_move.same_account.body':
    '車両を移動するには、別のアカウントにサインインしてください。',
  'car_move.this_account.title': 'サインイン中のアカウントを確認できませんでした',
  'car_move.cannot_take.title': 'そのアカウントはこの車両を受け取れません',
  'car_move.moved_elsewhere.title': 'それは車両の移動先のアカウントではありません',
  'car_move.moved_elsewhere.body':
    'アプリのアクセスの引き継ぎを完了するには、移動先のアカウントにサインインしてください。',
  'car_move.sign_in_error.title': 'そのアカウントにサインインできませんでした',
  'car_move.code_invalid':
    'このコードは使用できませんでした。確認するか、新しいコードを送信してください。',
  'car_move.no_account': 'このメールアドレスを使用しているアカウントはありません。',
  'car_move.unavailable': 'そのアカウントはまだここで車両を受け取れません。',
  'car_move.send_error':
    'コードを送信できませんでした。接続を確認して、もう一度お試しください。',
  'car_move.signed_out':
    '別のアカウントへのサインインが終了しました。もう一度サインインしてください。',
  'car_move.to': '移動先',
  'car_move.no_data':
    'データは移動しません。車両とその履歴はすべて、別のアカウントから引き続き読み取れます。',
  'car_move.shares_heading': '引き継がれる共有',
  'car_move.shares_body':
    'それぞれ別のアカウントから改めて共有されるため、アプリのアクセスは維持されます。',
  'car_move.shares_none': 'この車両は誰とも共有されていません。',
  'car_move.shares_error': '共有を読み込めませんでした',
  'car_move.move_action': '車両を移動',
  'car_move.confirm.title': '{{vehicle}}を{{email}}に移動しますか？',
  'car_move.confirm.body':
    'このアカウントから車両がなくなります。アプリのアクセスは維持されます。',
  'car_move.confirm.keep': 'このままにする',
  'car_move.moving': '移動しています…',
  'car_move.done.title': '車両を移動しました',
  'car_move.done.body': '履歴もすべて含めて、{{email}}に移動しました。',
  'car_move.ended.title': 'この車両はここでは移動できません',
  'car_move.refused.title': '移動は適用されませんでした',
  'car_move.refused.body':
    'サーバーが移動を拒否したため、車両はこのアカウントに残っています。もう一度お試しください。',
  'car_move.clock.title': 'サーバーと時刻を合わせられませんでした',
  'car_move.clock.body':
    '何も移動されていません。もう一度お試しください。繰り返し発生する場合は、デバイスの日付と時刻が自動設定になっているか確認してください。',
  'car_move.error.title': '移動が完了していません',
  'car_move.error.body':
    '途中で止まった可能性があります。再試行して完了してください。同じ処理が二重に行われることはありません。',
  'car_move.cancelled': 'キャンセルしました。何も移動されていません。',
  'car_move.leave.title': '移動を完了する前に終了しますか？',
  'car_move.leave.body':
    '移動を完了するまで、一部のアプリはこの車両を使用できません。後でリストのこの車両から完了できます。',
  'car_move.leave.confirm': '終了する',
  'car_move.leave.stay': 'このまま続ける',
  'car_move.finish_action': '移動を完了する',
  'car_move.finish_title': '{{vehicle}}の移動を完了',
  'car_move.finish_sign_in':
    '移動先のアカウントにサインインしてください。ここでのサインインはそのまま続きます。',
  'car_move.incomplete.title':
    '車両は移動しましたが、一部のアプリのアクセスはまだ引き継がれていません',
  'car_move.incomplete.body':
    'アクセスがまだ引き継がれていないアプリは、完了するまで車両を読み取れません。',
  'car_move.finish': '完了する',
  'car_move.dropped.title': 'これらのアプリはアクセスを失いました',
  'car_move.dropped.body':
    'アクセスを別のアカウントに引き継げませんでした。まだ必要な場合は、そのアカウントから車両をもう一度共有してください。',
  'car_move.started.clock.body':
    '移動が完了したかどうかはわかりません。もう一度お試しください。繰り返し発生する場合は、デバイスの日付と時刻が自動設定になっているか確認してください。',
  'car_move.started.cancelled':
    'キャンセルしました。移動はまだ完了していない可能性があります。再試行して完了してください。',
  // Selling a car, or transferring it to someone else
  'car_sell.action': '他の人に売却または譲渡',
  'car_sell.title': '{{vehicle}}を売却',
  'car_sell.code_heading': '譲渡コード',
  'car_sell.code_body':
    'このコードを新しい所有者に渡してください。新しい所有者は自分のアカウントの「車両を受け取る」に貼り付けます。',
  'car_sell.code_error': '売却を開始できませんでした',
  'car_sell.accept_label': '新しい所有者の受諾コード',
  'car_sell.accept_hint': 'あなたの譲渡コードを貼り付けた後に表示されます。',
  'car_sell.accept_invalid':
    'これは受諾コードではありません。確認して、もう一度貼り付けてください。',
  'car_sell.accept_wrong_car': 'この受諾コードは別の車両のものです。',
  'car_sell.choice': '売却前のあなたのデータを、新しい所有者が削除できるようにしますか？',
  'car_sell.keep.title': 'いいえ、データを残す',
  'car_sell.keep.body':
    '売却前のあなたのデータは残ります。新しい所有者が車両を削除しても、削除されるのはその所有者自身のデータだけです。',
  'car_sell.erasable.title': 'はい、削除できるようにする',
  'car_sell.erasable.body':
    '新しい所有者が車両とそのすべてのデータを削除すると、売却前のあなたのデータも削除されます。',
  'car_sell.summary_note':
    '新しい所有者には、この車両の概要が表示されます。あなたの走行履歴や位置情報が表示されることはありません。',
  'car_sell.sell_action': '車両を売却',
  'car_sell.confirm.title': '{{vehicle}}を売却しますか？',
  'car_sell.confirm.body':
    '「{{choice}}」を選択しました。車両は新しい所有者のものになります。この操作は元に戻せません。',
  'car_sell.confirm.buyer': '新しい所有者のアカウント：{{account}}',
  'car_sell.confirm.keep': '車両を残す',
  'car_sell.selling': '売却しています…',
  'car_sell.done.title': '車両を売却しました',
  'car_sell.done.keep':
    '車両は新しい所有者のものになりました。売却前のデータは引き続きあなたのものです。',
  'car_sell.done.erasable':
    '車両は新しい所有者のものになりました。新しい所有者は売却前のあなたのデータを削除できます。',
  'car_sell.done.earlier':
    'この売却は、以前の選択「{{choice}}」ですでに完了していました。',
  'car_sell.ended.title': 'この車両はここでは売却できません',
  'car_sell.acceptance_invalid.title': '受諾コードがこの売却と一致しません',
  'car_sell.acceptance_invalid.body': '新しい所有者に新しいコードを依頼してください。',
  'car_sell.self.title': 'その受諾コードはあなた自身のものです',
  'car_sell.self.body':
    '新しい所有者は、自分のアカウントにあなたの譲渡コードを貼り付けます。',
  'car_sell.buyer_unavailable.title': '新しい所有者のアカウントは利用できません',
  'car_sell.buyer_unavailable.body':
    'アカウントが削除されたか、車両を受け取れません。有効なアカウントからの受諾コードを新しい所有者に依頼してください。',
  'car_sell.refused.title': '売却は拒否されました',
  'car_sell.refused.body': '車両は引き続きあなたのものです。もう一度お試しください。',
  'car_sell.grant_kept.body':
    '何も変更されていませんが、新しい所有者の概要へのアクセスを取り消せませんでした。取り消すには、最初からやり直してください。',
  'car_sell.start_again': '最初からやり直す',
  'car_sell.clock.title': 'サーバーと時刻を合わせられませんでした',
  'car_sell.clock.body':
    '何も変更されていません。もう一度お試しください。繰り返し発生する場合は、デバイスの日付と時刻が自動設定になっているか確認してください。',
  'car_sell.error.title': '売却はまだ確認されていません',
  'car_sell.error.body':
    '完了している可能性があります。再試行して完了してください。同じ処理が二重に行われることはありません。',
  'car_sell.cancelled': 'キャンセルしました。何も変更されていません。',
  'car_sell.resume':
    'この車両の売却が完了している可能性があります。完了するには、同じ受諾コードを貼り付けてください。',
  'car_sell.locked.why': 'この売却が完了している可能性があるため、選択は保持されます。',
  'car_sell.locked.grant_kept.body':
    '完了したかどうかはわからず、新しい所有者の概要へのアクセスも取り消せませんでした。再試行して完了してください。同じ処理が二重に行われることはありません。',
  'car_sell.locked.clock.body':
    '売却が完了したかどうかはわかりません。もう一度お試しください。繰り返し発生する場合は、デバイスの日付と時刻が自動設定になっているか確認してください。',
  'car_sell.locked.cancelled':
    'キャンセルしました。売却が完了したかどうかはわかりません。再試行して完了してください。',
  // Receiving a car someone sells or transfers to the person
  'car_receive.title': '車両を受け取る',
  'car_receive.paste_label': '譲渡コード',
  'car_receive.paste_hint': '売り手が車両を売却するときに表示されます。',
  'car_receive.code_invalid':
    'これは譲渡コードではありません。確認して、もう一度貼り付けてください。',
  'car_receive.checking': '確認しています…',
  'car_receive.code_heading': 'あなたの受諾コード',
  'car_receive.code_body':
    'このコードを売り手に渡してください。売り手が売却を完了すると、車両が届きます。',
  'car_receive.vehicle': '車両：{{car}}',
  'car_receive.account': 'あなたのアカウント：{{account}}',
  'car_receive.waiting': '売り手を待っています…',
  'car_receive.leave_note':
    'この画面は閉じてもかまいません。売り手が完了するまで、車両は「受け取り待ち」と表示されます。',
  'car_receive.done.title': '車両を受け取りました',
  'car_receive.done.body': 'あなたの車両に追加されました。',
  'car_receive.stale.title': 'この譲渡コードは古くなっています',
  'car_receive.stale.body': '売り手に新しいコードを依頼してください。',
  'car_receive.self.title': 'この車両はすでにあなたのものです',
  'car_receive.unknown.title': 'この車両が見つかりませんでした',
  'car_receive.unknown.body':
    'コードを確認するか、売り手に新しいコードを依頼してください。',
  'car_receive.deleted.title': '売り手がこの車両を削除しました',
  'car_receive.deleted.body': 'この車両は届きません。',
  'car_receive.not_controlled.title': 'この車両は別の人に渡りました',
  'car_receive.not_controlled.body':
    '売り手は別のアカウントに売却しました。この車両は届きません。',
  'car_receive.error.title': '車両を受け取れませんでした',
  'car_receive.error.body': '接続を確認して、もう一度お試しください。',
  'car_receive.cancelled': 'キャンセルしました。何も変更されていません。',
  'car_receive.paused': '確認を停止しました。準備ができたら、もう一度確認してください。',
  'car_receive.check_again': 'もう一度確認',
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
  'add.tabs_label': '車両の指定方法',
  'add.tab.make_model': 'メーカー・車種・年式',
  'add.tab.vin': 'VIN',
  'add.make_model': 'メーカーと車種',
  'add.make_model_placeholder': 'Toyota Prius',
  'add.year': '年式',
  'add.country': '車両がある国',
  'add.vin': 'VIN（車台番号）',
  'add.vin_placeholder': '1N6AD0EVXCC459517',
  'add.check': '対応状況を確認',
  'compat.checking': '対応状況を確認しています…',
  'compat.supported': '{{vehicle}}は対応しています',
  'compat.unsupported': '{{vehicle}}は対応していません',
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
  'mint.creating': '車両を作成しています…',
  'mint.failed.title': '車両を追加できませんでした',
  'mint.failed.body':
    '車両の一覧からもう一度お試しいただくか、DIMOアプリで追加してください。',
  'mint.failed.cta': '車両の一覧に戻る',

  'tesla.authorize.title': 'Teslaアカウントを認証',
  'tesla.needs_access':
    '{{appName}}がサービスを提供するには、Teslaの車両データへのアクセスが必要です。',
  'tesla.perm.info': '車両情報',
  'tesla.perm.location': '車両の位置情報',
  'tesla.perm.profile': 'プロフィール',
  'tesla.perm.commands': '車両コマンド',
  'tesla.perm.charging': '充電の管理',
  'tesla.required': '必須',
  'tesla.recommended': '推奨',
  'tesla.authorize.cta': 'Teslaに進む',
  'tesla.key.title': 'バーチャルキーを追加',
  'tesla.key.body':
    'バーチャルキーを使うと、データがエンドツーエンドで暗号化され、更新の頻度が上がり、スマートフォンからコマンドを送れるようになります。',
  'tesla.key.remove': 'Teslaアプリからいつでも削除できます。<learn>詳しく見る</learn>',
  'tesla.key.vin': 'VIN {{vin}}',
  'tesla.key.cta': 'バーチャルキーを設定',
  'tesla.waiting.title': 'バーチャルキーを待っています',
  'tesla.waiting.body':
    'Teslaアプリでキーの追加を完了してから、この画面に戻ってください。',
  'tesla.waiting.cta': 'バーチャルキーを追加しました',
  'tesla.done.title': '設定が完了しました',
  'tesla.done.body':
    'Teslaが接続されました。{{appName}}で車両のデータとコマンドを利用できます。',
  'tesla.done.cta': '完了',
  'tesla.checking': 'Teslaの権限を確認しています…',
  'tesla.finalizing': '設定を完了しています…',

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
};

export default ja;
