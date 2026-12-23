// What SmartAgri keeps about a person, who sees it and how they stay in control.
// Every sentence here describes what the app really does; change this page in the
// same piece of work as any change to the data it holds.
import { useOutletContext } from 'react-router';
import { Cloud, Cookie, Database, Eye, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { HELP_CONTACT_CHANNELS } from '../data/translations';
import '../styles/tool-ui.css';

const SECTIONS = [
  { key: 'keep', Icon: Database },
  { key: 'see', Icon: Eye },
  { key: 'never', Icon: ShieldCheck },
  { key: 'cookies', Icon: Cookie },
  { key: 'weather', Icon: Cloud },
  { key: 'rights', Icon: SlidersHorizontal },
];

const T = {
  en: {
    title: 'Privacy',
    intro: 'What SmartAgri keeps about you, who can see it, and how you stay in control.',
    keep: [
      'What we keep',
      'Your name, email address, and the phone number and photo if you add them. The language you choose. Your farms, crops, cultivations, listings, orders, messages and ratings. Feedback you send us. Your password is stored scrambled, so nobody can read it.',
    ],
    see: [
      'Who can see it',
      'On an order, the other person sees your name and phone number, so you can arrange delivery. Your email address stays private. Administrators can see accounts and activity to run and protect the site. If something breaks, a report of the error and the page it happened on goes to Sentry, an error-tracking service. It does not include your account details, cookies or click history, and email addresses and phone numbers are removed from it. An error message can sometimes quote something you typed.',
    ],
    never: [
      'What we never do',
      'We do not sell your data, show ads or use tracking tools. We send email only about your account and your work here: sign-up codes, password resets, order updates, replies to your feedback and account deletion. Unless you turn them off in Settings, also weather alerts, task reminders, order expiry warnings and weekly summaries.',
    ],
    cookies: [
      'Cookies and storage',
      'One sign-in cookie keeps you logged in, and scripts on the page cannot read it. Your browser also remembers your language, your theme and which guides you have seen.',
    ],
    weather: [
      'Weather',
      'The weather tool asks Open-Meteo for the forecast of the district you choose, and for alerts SmartAgri asks it every day about the districts of your farms. It never receives your name or email address.',
    ],
    rights: [
      'Your choices',
      'In Settings > Account you can download a copy of your data or delete your account. It is deleted 7 days later, and you can change your mind until then. Your farms and listings are removed. Finished orders and star ratings stay visible to the other person under the name “Deleted user”; the notes, messages and review comments you wrote, and the feedback you sent us, are removed.',
    ],
    questions: 'Questions?',
  },
  si: {
    title: 'පෞද්ගලිකත්වය',
    intro:
      'SmartAgri ඔබ ගැන තබා ගන්නේ කුමක්ද, එය දැකිය හැක්කේ කාටද, සහ පාලනය ඔබ අතේ තබා ගන්නේ කෙසේද යන්න.',
    keep: [
      'අප තබා ගන්නේ',
      'ඔබේ නම, ඊමේල් ලිපිනය, සහ ඔබ එක් කළහොත් දුරකථන අංකය සහ ඡායාරූපය. ඔබ තෝරන භාෂාව. ඔබේ ගොවිපළ, බෝග, වගාවන්, ලැයිස්තු, ඇණවුම්, පණිවිඩ සහ ඇගයීම්. ඔබ අපට එවන ප්‍රතිචාර. ඔබේ මුරපදය කිසිවෙකුට කියවිය නොහැකි ලෙස කේතනය කර ගබඩා කෙරේ.',
    ],
    see: [
      'එය දැකිය හැක්කේ කාටද',
      'ඇණවුමකදී අනෙක් පාර්ශවයට ඔබේ නම සහ දුරකථන අංකය පෙනේ, එවිට භාර දීම සකස් කර ගත හැක. ඔබේ ඊමේල් ලිපිනය රහසිගතව පවතී. අඩවිය පවත්වාගෙන යාමට සහ ආරක්ෂා කිරීමට පරිපාලකයින්ට ගිණුම් සහ ක්‍රියාකාරකම් බැලිය හැක. යමක් වැරදුනහොත්, දෝෂය සහ එය සිදු වූ පිටුව පිළිබඳ වාර්තාවක් Sentry නම් දෝෂ වාර්තා කිරීමේ සේවාවට යවනු ලැබේ. එහි ඔබේ ගිණුමේ විස්තර, කුකී හෝ ඔබ ක්ලික් කළ දේවල ඉතිහාසය ඇතුළත් නොවන අතර, ඊමේල් ලිපින සහ දුරකථන අංක එයින් ඉවත් කෙරේ. ඇතැම් විට දෝෂ පණිවිඩයක ඔබ ටයිප් කළ යමක් සඳහන් විය හැක.',
    ],
    never: [
      'අපි කිසිවිටෙක නොකරන දේ',
      'අපි ඔබේ දත්ත විකුණන්නේ නැත, වෙළඳ දැන්වීම් පෙන්වන්නේ නැත, ලුහුබැඳීමේ මෙවලම් භාවිත කරන්නේ නැත. ඊමේල් එවන්නේ ඔබේ ගිණුම සහ මෙහි ඔබේ කටයුතු ගැන පමණි: ලියාපදිංචි කේත, මුරපද යළි පිහිටුවීම, ඇණවුම් යාවත්කාලීන, ඔබේ ප්‍රතිචාරවලට පිළිතුරු සහ ගිණුම මැකීම. ඔබ සැකසීම් තුළින් නවත්වා නැත්නම්, කාලගුණ අනතුරු ඇඟවීම්, කාර්ය මතක් කිරීම්, කල් ඉකුත් වන ඇණවුම් දැනුම්දීම් සහ සතිපතා සාරාංශ ද එවනු ලැබේ.',
    ],
    cookies: [
      'කුකී සහ ගබඩාව',
      'ඔබව පිවිසී තබා ගැනීමට එක් පිවිසුම් කුකියක් භාවිත වේ; පිටුවේ ස්ක්‍රිප්ට් වලට එය කියවිය නොහැක. ඔබේ බ්‍රවුසරය ඔබේ භාෂාව, තේමාව සහ ඔබ දැක ඇති මඟපෙන්වීම් ද මතක තබා ගනී.',
    ],
    weather: [
      'කාලගුණය',
      'කාලගුණ මෙවලම ඔබ තෝරන දිස්ත්‍රික්කයේ අනාවැකිය Open-Meteo වෙතින් ඉල්ලයි. අනතුරු ඇඟවීම් සඳහා SmartAgri ඔබේ ගොවිපළ ඇති දිස්ත්‍රික්ක ගැන ද දිනපතා එයින් අසයි. ඔබේ නම හෝ ඊමේල් ලිපිනය එයට කිසිවිටෙක නොයැවේ.',
    ],
    rights: [
      'ඔබේ තේරීම්',
      'සැකසීම් > ගිණුම තුළ ඔබේ දත්තවල පිටපතක් බාගන්න හෝ ඔබේ ගිණුම මකන්න. එය දින 7කට පසු මකනු ලැබේ, එතෙක් ඔබට අදහස වෙනස් කළ හැක. ඔබේ ගොවිපළ සහ ලැයිස්තු ඉවත් කෙරේ. අවසන් වූ ඇණවුම් සහ තරු ඇගයීම් අනෙක් පාර්ශවයට “මකා දැමූ පරිශීලකයා” යන නමින් පෙනේ; ඔබ ලියූ සටහන්, පණිවිඩ සහ ඇගයීම් අදහස් සහ ඔබ අපට එවූ ප්‍රතිචාර ඉවත් කෙරේ.',
    ],
    questions: 'ප්‍රශ්න තිබේද?',
  },
  ta: {
    title: 'தனியுரிமை',
    intro:
      'SmartAgri உங்களைப் பற்றி எதை வைத்திருக்கிறது, யார் பார்க்கலாம், கட்டுப்பாடு எப்படி உங்களிடமே இருக்கிறது.',
    keep: [
      'நாங்கள் வைத்திருப்பவை',
      'உங்கள் பெயர், மின்னஞ்சல் முகவரி, நீங்கள் சேர்த்தால் தொலைபேசி எண் மற்றும் புகைப்படம். நீங்கள் தேர்ந்தெடுக்கும் மொழி. உங்கள் பண்ணைகள், பயிர்கள், சாகுபடிகள், பட்டியல்கள், ஆர்டர்கள், செய்திகள், மதிப்பீடுகள். நீங்கள் எங்களுக்கு அனுப்பும் கருத்து. உங்கள் கடவுச்சொல் யாரும் படிக்க முடியாதபடி மறைக்குறியாக்கப்பட்டு சேமிக்கப்படுகிறது.',
    ],
    see: [
      'யார் பார்க்கலாம்',
      'ஆர்டரில் மறுபக்கத்தினர் உங்கள் பெயரையும் தொலைபேசி எண்ணையும் பார்ப்பார்கள், இதனால் விநியோகத்தை ஏற்பாடு செய்யலாம். உங்கள் மின்னஞ்சல் முகவரி தனிப்பட்டதாகவே இருக்கும். தளத்தை நடத்தவும் பாதுகாக்கவும் நிர்வாகிகள் கணக்குகளையும் செயல்பாடுகளையும் பார்க்கலாம். ஏதேனும் பழுதானால், பிழை மற்றும் அது நிகழ்ந்த பக்கம் பற்றிய அறிக்கை Sentry என்ற பிழைப் பதிவுச் சேவைக்கு அனுப்பப்படும். அதில் உங்கள் கணக்கு விவரங்கள், குக்கீகள், நீங்கள் சொடுக்கியவற்றின் வரலாறு ஆகியவை இருக்காது; மின்னஞ்சல் முகவரிகளும் தொலைபேசி எண்களும் நீக்கப்படும். சில நேரங்களில் பிழைச் செய்தியில் நீங்கள் தட்டச்சு செய்தது ஏதேனும் இடம்பெறலாம்.',
    ],
    never: [
      'நாங்கள் ஒருபோதும் செய்யாதவை',
      'உங்கள் தரவை நாங்கள் விற்பதில்லை, விளம்பரங்களைக் காட்டுவதில்லை, கண்காணிப்புக் கருவிகளைப் பயன்படுத்துவதில்லை. உங்கள் கணக்கு மற்றும் இங்குள்ள உங்கள் செயல்பாடுகள் தொடர்பாக மட்டுமே மின்னஞ்சல் அனுப்புகிறோம்: பதிவுக் குறியீடுகள், கடவுச்சொல் மீட்டமைப்பு, ஆர்டர் புதுப்பிப்புகள், உங்கள் கருத்துக்கான பதில்கள், கணக்கு நீக்கம். அமைப்புகளில் நீங்கள் நிறுத்தாவிட்டால், வானிலை எச்சரிக்கைகள், பணி நினைவூட்டல்கள், காலாவதியாகும் ஆர்டர் அறிவிப்புகள், வாராந்திரச் சுருக்கங்களும் அனுப்பப்படும்.',
    ],
    cookies: [
      'குக்கீகளும் சேமிப்பும்',
      'உங்களை உள்நுழைந்த நிலையில் வைக்க ஒரு உள்நுழைவு குக்கீ பயன்படுகிறது; பக்கத்தில் உள்ள ஸ்கிரிப்டுகளால் அதைப் படிக்க முடியாது. உங்கள் உலாவி உங்கள் மொழி, தீம், நீங்கள் பார்த்த வழிகாட்டிகளையும் நினைவில் வைக்கிறது.',
    ],
    weather: [
      'வானிலை',
      'வானிலைக் கருவி, நீங்கள் தேர்ந்தெடுக்கும் மாவட்டத்தின் முன்னறிவிப்பை Open-Meteo-விடம் கேட்கிறது. எச்சரிக்கைகளுக்காக, உங்கள் பண்ணைகள் உள்ள மாவட்டங்களைப் பற்றியும் SmartAgri தினமும் அதனிடம் கேட்கிறது. உங்கள் பெயரோ மின்னஞ்சல் முகவரியோ அதற்கு ஒருபோதும் அனுப்பப்படுவதில்லை.',
    ],
    rights: [
      'உங்கள் தேர்வுகள்',
      'அமைப்புகள் > கணக்கு பகுதியில் உங்கள் தரவின் நகலைப் பதிவிறக்கலாம் அல்லது கணக்கை நீக்கலாம். 7 நாட்களுக்குப் பிறகு அது நீக்கப்படும், அதுவரை உங்கள் முடிவை மாற்றலாம். உங்கள் பண்ணைகளும் பட்டியல்களும் அகற்றப்படும். முடிந்த ஆர்டர்களும் நட்சத்திர மதிப்பீடுகளும் “நீக்கப்பட்ட பயனர்” என்ற பெயரில் மறுபக்கத்தினருக்குத் தெரியும்; நீங்கள் எழுதிய குறிப்புகள், செய்திகள், மதிப்பீட்டுக் கருத்துகள் மற்றும் எங்களுக்கு அனுப்பிய கருத்துகள் அகற்றப்படும்.',
    ],
    questions: 'கேள்விகள் உள்ளதா?',
  },
};

export default function PrivacyPage() {
  const { lang } = useOutletContext();
  const t = T[lang] || T.en;
  const email = (HELP_CONTACT_CHANNELS[lang] || HELP_CONTACT_CHANNELS.en)[0];

  return (
    <div className="phelp priv">
      <header className="phelp__head">
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
      </header>
      <div className="phelp__grid priv__grid">
        {SECTIONS.map(({ key, Icon }) => (
          <section key={key} className="priv__card">
            <span className="phelp__icon">
              <Icon size={22} aria-hidden="true" />
            </span>
            <div>
              <h2>{t[key][0]}</h2>
              <p>{t[key][1]}</p>
            </div>
          </section>
        ))}
      </div>
      <h2>{t.questions}</h2>
      <p className="phelp__mail">
        {email.icon} <a href={`mailto:${email.value}`}>{email.value}</a>
      </p>
    </div>
  );
}
