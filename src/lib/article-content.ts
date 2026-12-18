import type { Locale } from "@/lib/locale";

export const ARTICLE_COVER_FALLBACK =
  "/images/articles/wanas-app-or-website-cover.png";
export const ARTICLE_COVER_EN =
  "/images/articles/wanas-app-or-website-cover-en.png";
export const ARTICLE_COVER_FR =
  "/images/articles/wanas-app-or-website-cover-fr.png";

const ARTICLE_COVER_FALLBACKS: Record<Locale, readonly string[]> = {
  ar: [],
  en: [ARTICLE_COVER_FALLBACK],
  fr: [ARTICLE_COVER_EN, ARTICLE_COVER_FALLBACK],
};

export function getArticleCoverImage(locale: Locale): string {
  if (locale === "en") return ARTICLE_COVER_EN;
  if (locale === "fr") return ARTICLE_COVER_FR;
  return ARTICLE_COVER_FALLBACK;
}

export function fallbackArticleCoverImage(
  image: HTMLImageElement,
  locale: Locale,
): void {
  if (image.dataset.fallbackLocale !== locale) {
    image.dataset.fallbackLocale = locale;
    delete image.dataset.fallbackIndex;
  }

  const fallbackIndex = Number(image.dataset.fallbackIndex ?? "0");
  if (!Number.isInteger(fallbackIndex) || fallbackIndex < 0) return;

  const fallback = ARTICLE_COVER_FALLBACKS[locale][fallbackIndex];
  if (!fallback) return;

  image.dataset.fallbackIndex = String(fallbackIndex + 1);
  image.src = fallback;
}

type ArticleSection = {
  title: string;
  paragraphs: string[];
};

export type MobileChatArticleContent = {
  title: string;
  summary: string;
  coverCaption: string;
  imageAlt: string;
  label: string;
  publishedDate: string;
  readingTime: string;
  lead: string;
  stepsHeading: string;
  stepsImageAlt: string;
  stepsImageCaption: string;
  featuresHeading: string;
  featuresImageAlt: string;
  featuresImageCaption: string;
  backHome: string;
  startChat: string;
  sections: ArticleSection[];
};

export const mobileChatArticle: Record<Locale, MobileChatArticleContent> = {
  ar: {
    title: "هل أحتاج إلى تطبيق وَنَس؟",
    summary:
      "ابدأ محادثة وَنَس من متصفح هاتفك مباشرة؛ لا حاجة إلى تنزيل تطبيق أو إنشاء حساب.",
    coverCaption:
      "وَنَس يعمل من المتصفح: ابدأ الدردشة من الهاتف دون تنزيل تطبيق منفصل.",
    imageAlt:
      "غلاف وَنَس: تطبيق أم موقع؟ دردش من متصفح هاتفك بدون تنزيل.",
    label: "دليل وَنَس",
    publishedDate: "١٧ ديسمبر ٢٠٢٦",
    readingTime: "٤ دقائق",
    lead:
      "لقاء جديد قد يبدأ من هاتفك، بخطوات بسيطة ومن دون تثبيت تطبيق. افتح الموقع، اختر ما يناسبك، ودع وَنَس يساعدك على بدء حديث عفوي.",
    stepsHeading: "كيف أبدأ محادثة على وَنَس من الهاتف؟",
    stepsImageAlt:
      "إنفوجرافيك يوضح ثلاث خطوات لبدء محادثة من الهاتف: فتح موقع وَنَس، بدء البحث، ثم الدردشة.",
    stepsImageCaption:
      "ثلاث خطوات بسيطة للانتقال من فتح الموقع إلى بدء محادثة.",
    featuresHeading: "ما أبرز مميزات وَنَس؟",
    featuresImageAlt:
      "بانر يلخص ثلاث مميزات في وَنَس: الأمان، والدخول من المتصفح دون تنزيل، والدردشة العشوائية.",
    featuresImageCaption:
      "الأمان، والدخول من المتصفح بلا تنزيل، والدردشة العشوائية في بانر واحد.",
    backHome: "العودة إلى الرئيسية",
    startChat: "ابدأ محادثة",
    sections: [
      {
        title: "افتح وَنَس من متصفح الهاتف",
        paragraphs: [
          "استخدم المتصفح المعتاد على هاتفك وانتقل إلى موقع وَنَس. التجربة تعمل من صفحة الويب، فلا تحتاج إلى تنزيل تطبيق منفصل أو إنشاء حساب شخصي.",
          "يمكنك حفظ الصفحة في المفضلة للعودة إليها لاحقًا؛ هذا اختياري ولا يؤثر في استخدام الموقع.",
        ],
      },
      {
        title: "اختر اللغة وابدأ",
        paragraphs: [
          "اختر لغة الواجهة التي تريحك، ثم حدّد لغة المحادثة. اختيار الدولة اختياري ويمكنك تركه على «الكل» إذا لم تكن لديك تفضيلات.",
          "اضغط «ابدأ وَنَس» لبدء البحث عن شخص متاح. لا تحتاج إلى إدخال بريد إلكتروني أو رقم هاتف.",
        ],
      },
      {
        title: "ابدأ الحديث ببساطة",
        paragraphs: [
          "بعد اكتمال المطابقة، ابدأ بتحية أو سؤال مفتوح. وإذا لم تعرف بمَ تبدأ، اختر اقتراحًا من بدايات الحديث وعدّله قبل الإرسال.",
          "تعمل المحادثة داخل المتصفح؛ اكتب رسالتك وأرسلها، ويمكنك متابعة الردود في الصفحة نفسها.",
        ],
      },
      {
        title: "راحتك وحدودك أولًا",
        paragraphs: [
          "لا تشارك كلمات المرور أو بيانات الدفع أو معلومات شخصية حساسة. تذكّر أن الطرف الآخر شخص لا تعرفه.",
          "يمكنك إنهاء اللقاء أو الانتقال إلى شخص آخر في أي وقت. وإذا شعرت بعدم الارتياح، استخدم «إبلاغ وحظر».",
        ],
      },
    ],
  },
  en: {
    title: "Do I need a WANAS app?",
    summary:
      "Start a WANAS conversation right from your phone browser—no app download or account needed.",
    coverCaption:
      "WANAS works in the browser, so you can start chatting on your phone without a separate app.",
    imageAlt:
      "WANAS cover: App or website? Chat from your phone browser without downloading an app.",
    label: "WANAS guide",
    publishedDate: "December 17, 2026",
    readingTime: "4 min read",
    lead:
      "A new conversation can start on your phone in a few simple steps, with no app to install. Open the website, choose what suits you, and let WANAS help you begin a casual chat.",
    stepsHeading: "How do I start a WANAS chat on my phone?",
    stepsImageAlt:
      "Infographic showing three steps to start a phone chat: open the WANAS website, start searching, then chat.",
    stepsImageCaption:
      "Three simple steps from opening the website to starting a conversation.",
    featuresHeading: "What are WANAS’s key features?",
    featuresImageAlt:
      "Banner highlighting three WANAS features: safety, browser access without a download, and random chat.",
    featuresImageCaption:
      "Safety, no-download browser access, and random chat in one banner.",
    backHome: "Back to home",
    startChat: "Start a chat",
    sections: [
      {
        title: "Open WANAS in your phone browser",
        paragraphs: [
          "Open your usual browser on your phone and visit the WANAS website. The experience runs on the web, so there is no separate app to download and no personal account to create.",
          "You can bookmark the page to return later. This is optional and does not affect how the website works.",
        ],
      },
      {
        title: "Choose a language and start",
        paragraphs: [
          "Choose the interface language you prefer, then select a conversation language. Country matching is optional; leave it on “Any” if you have no preference.",
          "Press “Start WANAS” to look for someone available. You do not need to enter an email address or phone number.",
        ],
      },
      {
        title: "Start with something simple",
        paragraphs: [
          "Once you are matched, begin with a greeting or an open question. If you are not sure what to say, choose a conversation starter and edit it before sending.",
          "Chat happens in your browser: write a message, send it, and read replies on the same page.",
        ],
      },
      {
        title: "Your comfort and boundaries come first",
        paragraphs: [
          "Do not share passwords, payment details, or sensitive personal information. Remember that the other person is someone you do not know.",
          "You can end the conversation or move on at any time. If something makes you uncomfortable, use “Report and block”.",
        ],
      },
    ],
  },
  fr: {
    title: "Faut-il installer l’application WANAS ?",
    summary:
      "Commence une conversation WANAS depuis le navigateur de ton téléphone, sans télécharger d’application ni créer de compte.",
    coverCaption:
      "WANAS fonctionne dans le navigateur : commence à discuter depuis ton téléphone sans application séparée.",
    imageAlt:
      "Visuel WANAS : application ou site web ? Discute depuis le navigateur de ton téléphone, sans téléchargement.",
    label: "Guide WANAS",
    publishedDate: "17 décembre 2026",
    readingTime: "4 min de lecture",
    lead:
      "Une nouvelle rencontre peut commencer sur ton téléphone en quelques étapes, sans installer d’application. Ouvre le site, choisis tes préférences et laisse WANAS t’aider à lancer une conversation spontanée.",
    stepsHeading: "Comment démarrer une conversation WANAS sur mon téléphone ?",
    stepsImageAlt:
      "Infographie en trois étapes pour discuter sur téléphone : ouvrir le site WANAS, lancer la recherche, puis échanger.",
    stepsImageCaption:
      "Trois étapes simples, de l’ouverture du site au début de la conversation.",
    featuresHeading: "Quels sont les principaux atouts de WANAS ?",
    featuresImageAlt:
      "Bannière présentant trois atouts de WANAS : sécurité, accès depuis le navigateur sans téléchargement et chat aléatoire.",
    featuresImageCaption:
      "Sécurité, accès sans téléchargement et chat aléatoire réunis dans une bannière.",
    backHome: "Retour à l’accueil",
    startChat: "Commencer une conversation",
    sections: [
      {
        title: "Ouvre WANAS dans le navigateur de ton téléphone",
        paragraphs: [
          "Utilise le navigateur habituel de ton téléphone et ouvre le site WANAS. Le service fonctionne sur le web : aucune application séparée ni compte personnel à créer.",
          "Tu peux ajouter la page à tes favoris pour la retrouver plus tard. C’est facultatif et cela ne change pas l’utilisation du site.",
        ],
      },
      {
        title: "Choisis une langue et lance la recherche",
        paragraphs: [
          "Choisis la langue de l’interface, puis celle de la conversation. Le choix du pays est facultatif : laisse « Tous » si tu n’as pas de préférence.",
          "Appuie sur « Commencer avec WANAS » pour chercher une personne disponible. Tu n’as pas besoin de saisir une adresse e-mail ou un numéro de téléphone.",
        ],
      },
      {
        title: "Commence simplement",
        paragraphs: [
          "Une fois la mise en relation terminée, commence par un salut ou une question ouverte. Si tu manques d’inspiration, choisis une suggestion et modifie-la avant de l’envoyer.",
          "La conversation se déroule dans le navigateur : écris un message, envoie-le et lis les réponses sur la même page.",
        ],
      },
      {
        title: "Ton confort et tes limites d’abord",
        paragraphs: [
          "Ne partage pas de mots de passe, de données de paiement ni d’informations personnelles sensibles. N’oublie pas que l’autre personne est inconnue.",
          "Tu peux terminer la conversation ou passer à quelqu’un d’autre à tout moment. Si tu ne te sens pas à l’aise, utilise « Signaler et bloquer ».",
        ],
      },
    ],
  },
};
