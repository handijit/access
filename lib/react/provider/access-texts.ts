import { createTextsContext } from "@handijitcom/app-kit/react";
import type { TextsProviderProps } from "@handijitcom/app-kit/react";

// Every word of the screens, in Turkish; a program replaces any of them with
// `AccessTextsProvider` (app-kit's one text pattern). Placeholders are `{name}`, filled by
// app-kit's `fillText`. The store's and the verdict's sentences are `ACCESS_TEXTS`.
const ACCESS_SCREEN_TEXTS = {
  common: {
    save: "Kaydet",
    cancel: "Vazgeç",
    close: "Kapat",
    remove: "Sil",
    edit: "Düzenle",
    required: "(zorunlu)",
    showSecret: "Göster",
    hideSecret: "Gizle",
    loadFailed: "Liste yüklenemedi. Yeniden deneyin.",
    failed: "İşlem tamamlanamadı. Yeniden deneyin.",
    active: "Etkin",
    passive: "Pasif",
    all: "Tümü",
    none: "—",
    yes: "Evet",
  },
  lock: {
    title: "Giriş",
    openingTitle: "Açılış parolası",
    openingHint: "Bu bilgisayarda program açılış parolasıyla korunuyor.",
    openingPassword: "Açılış parolası",
    open: "Programı aç",
    chooseUser: "Kullanıcınızı seçin",
    secretPin: "PIN",
    secretPassword: "Parola",
    secretPinInline: "PIN",
    secretPasswordInline: "parola",
    signIn: "Giriş yap",
    lockedAs: "{name} için kilitli",
    unlock: "Kilidi aç",
    otherUser: "Başka kullanıcı",
    back: "Geri",
    claimTitle: "{name}: bu bilgisayarda yeni {secret}",
    claimHint:
      "Bu bilgisayarda henüz PIN ya da parolanız yok. Yeni bir tane belirleyin; ilk kurulumdan sonra bir yöneticinin onayı gerekir.",
    newSecret: "Yeni {secret}",
    repeatSecret: "Yeni {secret} (tekrar)",
    mismatch: "İki giriş aynı değil.",
    approverCode: "Onaylayan yöneticinin kodu",
    approverSecret: "Onaylayan yöneticinin parolası",
    claim: "Belirle",
    forgot: "Yönetici parolamı unuttum",
    recoverTitle: "Kurtarma anahtarıyla yeni parola",
    recoverAdmin: "Yönetici",
    recoverKey: "Kurtarma anahtarı",
    recoverPassword: "Yeni parola",
    recover: "Parolayı yenile",
    loading: "Kullanıcılar okunuyor…",
    empty: "Etkin kullanıcı yok.",
  },
  users: {
    title: "Kullanıcılar",
    add: "Yeni kullanıcı",
    editTitle: "Kullanıcıyı düzenle",
    addTitle: "Yeni kullanıcı",
    empty:
      "Henüz kullanıcı yok. İlk kullanıcı parolası olan bir yönetici olmalı.",
    name: "Ad",
    code: "Kısa kod",
    role: "Rol",
    secretKind: "Giriş türü",
    secret: "PIN ya da parola",
    secretKeep: "Boş bırakırsanız bu bilgisayardaki PIN ya da parola değişmez.",
    status: "Durum",
    lastSignIn: "Son giriş",
    scopes: "Yetki kapsamı",
    scopesHint:
      "Seçim yapmadığınız boyutta kullanıcı bütün kayıtları görür; rolün sınırladığı boyutta hiçbirini.",
    noSecret: "Bu bilgisayarda PIN ya da parola yok",
    removeTitle: "Kullanıcı silinsin mi?",
    removeText: "{name} silinecek; geçmişi denetim kaydında kalır.",
    recoveryKey: "Kurtarma anahtarı",
  },
  roles: {
    title: "Roller",
    add: "Yeni rol",
    addTitle: "Yeni rol",
    editTitle: "Rolü düzenle",
    empty: "Rol yok.",
    name: "Rol adı",
    description: "Açıklama",
    permissions: "Yetkiler",
    limited: "Yalnız kendine atanan kayıtlar",
    limitedHint:
      "İşaretli boyutta bu roldeki kullanıcı yalnız kendisine atanan kayıtları görür (eğitmen yalnız kendi seanslarını).",
    users: "Kullanıcı",
    admin: "Her yetki",
    builtin: "Hazır rol",
    removeTitle: "Rol silinsin mi?",
    removeText: "{name} rolü silinecek.",
  },
  units: {
    title: "Birimler",
    add: "Yeni {kind}",
    addTitle: "Yeni {kind}",
    editTitle: "{kind} düzenle",
    kind: "Tür",
    name: "Ad",
    status: "Durum",
    users: "Kapsamındaki kullanıcı",
    empty: "Bu türde birim yok.",
    noKinds: "Programda birim türü tanımlı değil.",
    removeTitle: "Birim silinsin mi?",
    removeText: "{name} silinecek.",
  },
  periods: {
    title: "Dönem kilidi",
    add: "Dönem kilitle",
    addTitle: "Dönem kilitle",
    editTitle: "Kilidi taşı",
    domain: "Alan",
    allDomains: "Bütün kayıtlar",
    through: "Kilitli son gün",
    reason: "Gerekçe",
    updated: "Değişti",
    empty: "Kilitli dönem yok.",
    unlock: "Kilidi kaldır",
    unlockTitle: "Kilit kaldırılsın mı?",
    unlockText: "{domain} için {through} ve öncesi yeniden yazılabilir olacak.",
  },
  audit: {
    title: "Denetim",
    user: "Kullanıcı",
    role: "Rol",
    table: "Tablo",
    from: "Başlangıç günü",
    through: "Bitiş günü",
    at: "Zaman",
    record: "Kayıt",
    action: "İşlem",
    details: "Ayrıntı",
    nobody: "Sistem",
    more: "Daha eski kayıtlar",
    empty: "Bu süzgeçle kayıt yok.",
    verify: "Zinciri doğrula",
    intact: "Denetim kaydı bütün: {count} satır doğrulandı.",
    broken:
      "Denetim kaydı {seq}. satırda bozulmuş; kayıt sonradan değiştirilmiş olabilir.",
    ops: {
      insert: "Ekleme",
      update: "Değişiklik",
      delete: "Silme",
      restore: "Geri alma",
      purge: "İmha",
      event: "Olay",
    },
  },
  recovery: {
    title: "Kurtarma anahtarı",
    hint: "Yönetici parolası unutulursa bu anahtarla yeni parola belirlenir. Anahtar yalnız bir kez gösterilir; yazıp güvenli bir yerde saklayın.",
    password: "Yönetici parolanız",
    create: "Anahtar oluştur",
    renew: "Yeni anahtar oluştur",
    shown: "Anahtarınız (bir daha gösterilmeyecek):",
  },
  confirm: {
    title: "Yönetici onayı",
    password: "Yönetici parolası",
    confirm: "Onayla",
  },
};

/** The screens' words: `ACCESS_SCREEN_TEXTS`, or a program's laid over them. */
type AccessScreenTexts = typeof ACCESS_SCREEN_TEXTS;

const { TextsProvider, useTexts } = createTextsContext(ACCESS_SCREEN_TEXTS, {
  name: "AccessTexts",
});

/** Props of `AccessTextsProvider`: the words to replace (`texts`) and the screens below. */
type AccessTextsProviderProps = TextsProviderProps<AccessScreenTexts>;

/** Gives every screen below it the program's words, over those of a provider above. */
const AccessTextsProvider = TextsProvider;

/** The words of the nearest `AccessTextsProvider`, or the defaults. */
const useAccessTexts = (): AccessScreenTexts => useTexts();

export type { AccessScreenTexts, AccessTextsProviderProps };
export { ACCESS_SCREEN_TEXTS, AccessTextsProvider, useAccessTexts };
