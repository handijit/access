import type { TextOverrides } from "@handijitcom/app-kit";

// Every sentence a user may read, in Turkish. A program replaces any of them through the `texts`
// option of the store, the session, the verdict and the period lock hook (@handijitcom/app-kit's
// `mergeTexts`). Placeholders are `{name}`, filled by app-kit's `fillText`.
const ACCESS_TEXTS = {
  // `{secret}` at the start of a sentence, and `{secret}` inside one.
  secretWords: { pin: "PIN", password: "Parola" },
  secretWordsInline: { pin: "PIN", password: "parola" },
  permissions: {
    users: "Kullanıcı ve rol yönetimi",
    audit: "Denetim kaydını görme",
    periodLock: "Dönem kilidi koyma ve kaldırma",
    group: "Yönetim",
  },
  admin: {
    name: "Yönetici",
    description:
      "Her işlemi yapar; kullanıcıları, rolleri ve dönem kilidini yönetir.",
  },
  verdict: {
    signedOut:
      "Oturum kapalı. Devam etmek için kullanıcınızı seçip PIN ya da parolanızı girin.",
    locked:
      "Program kilitli. Kilidi açmak için PIN ya da parolanızı girin; işiniz yerinde duruyor.",
    forbidden:
      "Bu işlem için yetkiniz yok ({permissions}). Rolünüze bu yetkiyi yönetici ekleyebilir.",
    outOfScope:
      "Bu kayıt yetki kapsamınızın dışında ({dimension}). Kapsamınızı yönetici genişletebilir.",
    opening:
      "Program açılış parolasıyla korunuyor. Devam etmek için açılış parolasını girin.",
  },
  signIn: {
    notFound: "Bu kodla kayıtlı bir kullanıcı yok.",
    passive: "{name} pasif; giriş için bir yönetici etkinleştirmeli.",
    noSecret:
      "{name} bu bilgisayarda henüz {secret} belirlemedi; önce {secret} belirleyip öyle giriş yapın.",
    throttled:
      "Çok sayıda yanlış deneme. {seconds} saniye sonra yeniden deneyin.",
    wrongThenWait:
      "{secret} {failed} kez yanlış girildi. {seconds} saniye sonra yeniden deneyin.",
    wrong: "{secret} yanlış. {left} deneme hakkınız kaldı.",
    signedOut: "Önce giriş yapın.",
  },
  secret: {
    pin: "PIN 4 ile 8 arasında rakamdan oluşmalı.",
    passwordShort: "Parola en az {min} karakter olmalı.",
    passwordLong: "Parola en çok {max} karakter olabilir.",
    requiredPin: "Bir PIN belirleyin.",
    requiredPassword: "Bir parola belirleyin.",
    same: "Yeni {secret} eskisiyle aynı olmasın.",
    changed: "{secret} değiştirildi.",
    set: "{secret} belirlendi; giriş yapabilirsiniz.",
    alreadySet:
      "{name} bu bilgisayarda {secret} belirlemiş. Unuttuysa bir yönetici Kullanıcılar ekranından yenileyebilir.",
    approverNeeded:
      "Bu bilgisayarda {secret} belirlemek için bir yöneticinin onayı gerekiyor: yönetici kendi kodunu ve parolasını yazsın.",
    approverNotAdmin: "Onay veren kullanıcı etkin bir yönetici değil.",
    firstAdmin:
      "Bu bilgisayarda önce bir yönetici kendi parolasını belirlemeli; diğer kullanıcılar onun onayıyla belirler.",
  },
  users: {
    notFound:
      "Kullanıcı bulunamadı; silinmiş olabilir. Listeyi yenileyip yeniden seçin.",
    name: "Kullanıcının adını yazın.",
    code: "Kısa kod en çok 12 harf ya da rakam olmalı; boşluk olmasın.",
    codeTaken: 'Bu kod "{name}" kullanıcısında kayıtlı.',
    role: "Seçilen rol bulunamadı.",
    firstAdmin:
      "İlk kullanıcı parolası olan bir yönetici olmalı; programın anahtarı onda durur.",
    chooseAdmin: "Yönetici seçin.",
    choosePassword: "Parola seçin.",
    firstActive: "İlk kullanıcı etkin olmalı.",
    reenable:
      "Kullanıcıları yeniden açmak için bu yöneticiye yeni bir parola belirleyin.",
    lastAdmin:
      "Bu, programdaki son etkin yönetici. Önce başka bir kullanıcıyı yönetici yapın.",
    lastAdminRemove: "Bu, programdaki son etkin yönetici; silinemez.",
    self: "Kendi kullanıcınızı silemezsiniz. Başka bir yönetici silebilir.",
    onlyAdminDisables: "Kullanıcıları yalnızca bir yönetici kapatabilir.",
    disabled:
      "Kullanıcılar kapatıldı. Program artık giriş istemiyor; kullanıcılar ve geçmiş yerinde duruyor.",
    scopeDimension: "Bilinmeyen yetki kapsamı: {dimension}.",
    scopeValue: "Yetki kapsamındaki kayıt geçersiz.",
    scopeUnit:
      "Seçilen {dimension} bulunamadı; silinmiş olabilir. Listeyi yenileyip yeniden seçin.",
  },
  units: {
    notFound:
      "Birim bulunamadı; silinmiş olabilir. Listeyi yenileyip yeniden seçin.",
    kind: "Bilinmeyen birim türü: {kind}.",
    kindChange:
      "Bir birimin türü değiştirilemez; yeni türde ayrı bir birim ekleyin.",
    name: "Birimin adını yazın (en çok 80 karakter).",
    nameTaken: 'Bu adla bir {dimension} zaten var: "{name}".',
    inUse:
      "Bu birim {count} kullanıcının yetki kapsamında. Önce onların kapsamından çıkarın ya da birimi pasif yapın.",
  },
  roles: {
    notFound:
      "Rol bulunamadı; silinmiş olabilir. Listeyi yenileyip yeniden seçin.",
    name: "Rolün adını yazın.",
    nameTaken: "Bu adla bir rol zaten var.",
    adminLocked: "Yönetici rolü her yetkiyi taşır ve değiştirilemez.",
    builtinRemove:
      "Programın hazır rolleri silinemez; yetkilerini değiştirebilirsiniz.",
    inUse: "Bu rolde {count} kullanıcı var. Önce onlara başka bir rol verin.",
    unknownPermission: "Bilinmeyen yetki: {permission}.",
    unknownDimension: "Bilinmeyen yetki kapsamı: {dimension}.",
  },
  recovery: {
    noKey:
      "Bu kurulumda kurtarma anahtarı yok. Başka bir yönetici parolanızı Kullanıcılar ekranından yenileyebilir; yönetici yoksa Han Dijit destek ile görüşün.",
    usersOff: "Kullanıcılar kapalı; program parola sormuyor.",
    onlyAdmin: "Kurtarma anahtarını yalnızca etkin bir yönetici oluşturabilir.",
    passwordForNew: "Yeni anahtar için yönetici parolanızı yazın.",
    notAdmin: "Bu kullanıcı etkin bir yönetici değil.",
    throttled:
      "Çok sayıda yanlış anahtar denendi. {seconds} saniye sonra yeniden deneyin.",
    wrongThenWait:
      "Anahtar {failed} kez yanlış girildi. {seconds} saniye sonra yeniden deneyin.",
    wrong: "Kurtarma anahtarı yanlış. {left} deneme hakkınız kaldı.",
    recovered:
      "Yönetici parolası yenilendi. Kullanılan anahtar artık geçmez; hemen yeni bir anahtar oluşturun.",
  },
  opening: {
    set: "Açılış parolası belirlendi; program her açılışta bu parolayı soracak.",
    removed: "Açılış parolası kaldırıldı; program parola sormadan açılacak.",
    notSet: "Açılış parolası belirlenmemiş; program parola sormadan açılıyor.",
    opened: "Program açıldı.",
    wrong: "Açılış parolası yanlış. {left} deneme hakkınız kaldı.",
    wrongThenWait:
      "Açılış parolası {failed} kez yanlış girildi. {seconds} saniye sonra yeniden deneyin.",
  },
  adminPassword: {
    set: "Yönetici parolası belirlendi; silme ve iptal gibi işlemler bu parolayla onaylanacak.",
    changed: "Yönetici parolası değiştirildi.",
    currentNeeded:
      "Yönetici parolasını değiştirmek için şu anki yönetici parolasını yazın.",
    same: "Yeni yönetici parolası eskisiyle aynı olmasın.",
    notSet:
      "Yönetici parolası belirlenmemiş. Önce Ayarlar ekranından bir yönetici parolası belirleyin.",
    purpose: "Onaylanacak işlem tanınmıyor.",
    confirmed:
      "Onaylandı; {minutes} dakika boyunca bu işlem için parola yeniden sorulmayacak.",
    wrong: "Yönetici parolası yanlış. {left} deneme hakkınız kaldı.",
    wrongThenWait:
      "Yönetici parolası {failed} kez yanlış girildi. {seconds} saniye sonra yeniden deneyin.",
  },
  periods: {
    locked:
      "{date} tarihli kayıt kilitli dönemde ({through} ve öncesi kilitli). Yazmak için dönem kilidini bir yönetici kaldırmalı.",
    date: "Kilit tarihi geçerli bir gün olmalı (YYYY-AA-GG).",
    domain:
      "Kilit alanı * ya da bir paket kısa adı olmalı (küçük harf, rakam ve _).",
  },
};

/** The package's sentences: `ACCESS_TEXTS`, or a program's words laid over it. */
type AccessTexts = typeof ACCESS_TEXTS;

/** A program's overrides of `ACCESS_TEXTS`, as app-kit's `mergeTexts` takes them. */
type AccessTextOverrides = TextOverrides<AccessTexts>;

export type { AccessTextOverrides, AccessTexts };
export { ACCESS_TEXTS };
