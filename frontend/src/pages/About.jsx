import '../styles/About.css';
import { teamRoleLabel, aboutWord } from '../utils/labels';

const ABOUT_T = {
  en: {
    heroBadge: 'About Us',
    heroTitle: 'About SmartAgri',
    heroSub:
      'A smart agriculture platform connecting Sri Lankan farmers, land owners, and traders — with AI-powered crop planning, a live marketplace, and full administrative oversight.',
    problemTitle: 'The Problem',
    problemText:
      'Many farmers and land owners face difficulty choosing the most suitable crop for their land. They may not know the correct planting season, soil requirements, fertilizer needs, expected yield, production cost, or selling price. Without reliable information, farming decisions can lead to poor harvests and financial loss.',
    solutionTitle: 'Our Solution',
    solutionText:
      'SmartAgri supports users with AI-powered crop recommendation, explainable results, step-by-step crop guidance, yield and price estimation, weather-based farming advice, and a full peer-to-peer crop marketplace — all tailored for Sri Lankan agro-ecological conditions.',
    modulesTitle: 'System Modules',
    modulesSub: 'Five active modules covering the full farming journey',
    teamTitle: 'Our Team',
    teamSub: 'The people building smarter farming tools for Sri Lanka',
    techTitle: 'Technology Stack',
    techSub: 'Built with modern, production-grade tools',
    sysLabel: 'System',
    teamLabel: 'Team',
    stackLabel: 'Stack',
    missionLabel: 'MISSION & VISION',
    missionTitle: 'What drives us',
    missionSub:
      'We believe every Sri Lankan farmer deserves access to the best agricultural intelligence.',
    missionCardTitle: 'Our Mission',
    missionCardText:
      'Empower Sri Lankan farmers, land owners, and traders with AI-driven insights and a connected marketplace to make better decisions, reduce losses, and improve livelihoods — for free.',
    visionCardTitle: 'Our Vision',
    visionCardText:
      'A future where every farmer has the same quality of agricultural intelligence and market access, regardless of where they are or what resources they have.',
    impactLabel: 'IMPACT',
    impactTitle: 'Designed for real-world results',
    impactNums: [
      { num: '5', suffix: '', label: 'Platform Modules' },
      { num: '3', suffix: '', label: 'User Roles' },
      { num: '25', suffix: '+', label: 'Sri Lankan Districts' },
      { num: '20', suffix: '+', label: 'Application Pages' },
    ],
    builtByLabel: 'Built by',
    contactLabel: 'Contact',
    contactTitle: 'Contact Us',
    contactSub: 'Have questions or feedback? Reach out to the SmartAgri team.',
    contactEmail: 'Email',
    contactProject: 'Location',
    contactProjectVal: 'Sri Lanka',
    contactNote:
      "SmartAgri is built and maintained by a small team focused on Sri Lankan agriculture. We'd love to hear from you.",
  },
  si: {
    heroBadge: 'අප ගැන',
    heroTitle: 'SmartAgri ගැන',
    heroSub: 'ශ්‍රී ලාංකික ගොවීන්, ඉඩම් හිමිකරුවන් සහ වෙළෙන්දන් සම්බන්ධ කරන AI මත පදනම් වූ ගොවිතැන් වේදිකාව.',
    problemTitle: 'ගැටළුව',
    problemText:
      'බොහෝ ගොවීන් සහ ඉඩම් හිමිකරුවන් ඔවුන්ගේ ඉඩමට වඩාත් සුදුසු බෝගය තෝරා ගැනීමේ දුෂ්කරතාවන්ට මුහුණ දෙති. නිවැරදි රෝපණ කන්නය, පසෙහි අවශ්‍යතා, පොහොර අවශ්‍යතා, අපේක්ෂිත අස්වැන්න, නිෂ්පාදන පිරිවැය හෝ විකුණුම් මිල ඔවුන් නොදන්නා විය හැක. විශ්වාසදායක තොරතුරු නොමැතිව ගන්නා ගොවිතැන් තීරණ දුර්වල අස්වනු සහ මූල්‍ය අලාභ ඇති කළ හැක.',
    solutionTitle: 'අපගේ විසඳුම',
    solutionText:
      'SmartAgri, AI-පදනම් බෝග නිර්දේශය, ක්‍රමානුකූල බෝග මාර්ගෝපදේශය, අස්වැන්න ගණනය, කාලගුණ උපදෙස් සහ සම්පූර්ණ වෙළඳ වේදිකාව ලබා දෙයි.',
    modulesTitle: 'පද්ධති මොඩියුල',
    modulesSub: 'සම්පූර්ණ ගොවිතැන් ගමන ආවරණය කරන ක්‍රියාකාරී මොඩියුල පහක්',
    teamTitle: 'අපගේ කණ්ඩායම',
    teamSub: 'ශ්‍රී ලංකාව සඳහා වඩාත් ස්මාර්ට් ගොවිතැන් මෙවලම් ගොඩනඟන පිරිස',
    techTitle: 'භාවිත තාක්ෂණ',
    techSub: 'නවීන, නිෂ්පාදන මට්ටමේ මෙවලම් භාවිතයෙන් ගොඩනගන ලදී',
    sysLabel: 'පද්ධතිය',
    teamLabel: 'කණ්ඩායම',
    stackLabel: 'තාක්ෂණ',
    missionLabel: 'මෙහෙවර සහ දැක්ම',
    missionTitle: 'අපව ගෙනයන්නේ කුමක්ද',
    missionSub: 'ශ්‍රී ලාංකික සෑම ගොවියෙකුම හොඳම කෘෂිකාර්මික බුද්ධිය ලැබිය යුතු බව අපි විශ්වාස කරමු.',
    missionCardTitle: 'අපගේ මෙහෙවර',
    missionCardText:
      'ශ්‍රී ලාංකික ගොවීන් AI මත පදනම් වූ විශ්ලේෂණ සහ සම්බන්ධිත වෙළඳ වේදිකාවක් සමඟ සවිබල ගැන්වීම — නොමිලේ.',
    visionCardTitle: 'අපගේ දැක්ම',
    visionCardText:
      'සෑම ගොවියෙකුටම ඔවුන් සිටින ස්ථානය නොසලකා හොඳම කෘෂිකාර්මික බුද්ධිය සහ වෙළඳ ප්‍රවේශය ලැබෙන අනාගතයක්.',
    impactLabel: 'බලපෑම',
    impactTitle: 'සැබෑ ප්‍රතිඵල සඳහා සැලසුම් කරන ලදී',
    impactNums: [
      { num: '5', suffix: '', label: 'වේදිකා මොඩියුල' },
      { num: '3', suffix: '', label: 'පරිශීලක භූමිකා' },
      { num: '25', suffix: '+', label: 'ශ්‍රී ලාංකික දිස්ත්‍රික්ක' },
      { num: '20', suffix: '+', label: 'යෙදුම් පිටු' },
    ],
    builtByLabel: 'නිර්මාණය කළේ',
    contactLabel: 'සම්බන්ධතා',
    contactTitle: 'සම්බන්ධ කරගන්න',
    contactSub: 'ප්‍රශ්න හෝ ප්‍රතිචාර ඇතිද? SmartAgri කණ්ඩායමට සම්බන්ධ වන්න.',
    contactEmail: 'ඊමේල්',
    contactProject: 'ස්ථානය',
    contactProjectVal: 'ශ්‍රී ලංකාව',
    contactNote:
      'SmartAgri, ශ්‍රී ලාංකික කෘෂිකර්මය කෙරෙහි අවධානය යොමු කළ කුඩා කණ්ඩායමක් විසින් ගොඩනඟා නඩත්තු කරයි.',
  },
  ta: {
    heroBadge: 'எங்களைப் பற்றி',
    heroTitle: 'SmartAgri பற்றி',
    heroSub: 'இலங்கை விவசாயிகள், நில உரிமையாளர்கள் மற்றும் வணிகர்களை இணைக்கும் AI-இயக்கப்படும் விவசாய தளம்.',
    problemTitle: 'பிரச்சனை',
    problemText:
      'பல விவசாயிகள் மற்றும் நில உரிமையாளர்கள் தங்கள் நிலத்திற்கு மிகவும் பொருத்தமான பயிரைத் தேர்வு செய்வதில் சிரமப்படுகிறார்கள். சரியான நடவுப் பருவம், மண் தேவைகள், உரத் தேவைகள், எதிர்பார்க்கப்படும் மகசூல், உற்பத்திச் செலவு அல்லது விற்பனை விலை ஆகியவை அவர்களுக்குத் தெரியாமல் இருக்கலாம். நம்பகமான தகவல் இல்லாமல் எடுக்கப்படும் விவசாய முடிவுகள் மோசமான அறுவடைக்கும் நிதி இழப்புக்கும் வழிவகுக்கும்.',
    solutionTitle: 'எங்கள் தீர்வு',
    solutionText:
      'SmartAgri, AI பயிர் பரிந்துரை, படிப்படியான வழிகாட்டுதல், மகசூல் மதிப்பீடு, வானிலை ஆலோசனை மற்றும் முழுமையான வர்த்தக தளம் வழங்குகிறது.',
    modulesTitle: 'அமைப்பு தொகுதிகள்',
    modulesSub: 'முழு விவசாய பயணத்தை உள்ளடக்கிய ஐந்து செயலில் உள்ள தொகுதிகள்',
    teamTitle: 'எங்கள் குழு',
    teamSub: 'இலங்கைக்காகச் சிறந்த விவசாய கருவிகளை உருவாக்கும் குழு',
    techTitle: 'தொழில்நுட்ப அடுக்கு',
    techSub: 'நவீன, தரமான கருவிகளுடன் கட்டப்பட்டது',
    sysLabel: 'அமைப்பு',
    teamLabel: 'குழு',
    stackLabel: 'தொழில்நுட்பம்',
    missionLabel: 'நோக்கம் & தொலைநோக்கு',
    missionTitle: 'எங்களை இயக்குவது என்ன',
    missionSub:
      'ஒவ்வொரு இலங்கை விவசாயியும் சிறந்த வேளாண் நுண்ணறிவை அணுக தகுதியானவர் என்று நாங்கள் நம்புகிறோம்.',
    missionCardTitle: 'எங்கள் நோக்கம்',
    missionCardText:
      'இலங்கை விவசாயிகளை AI நுண்ணறிவு மற்றும் இணைக்கப்பட்ட சந்தையுடன் வலுப்படுத்துவது — இலவசமாக.',
    visionCardTitle: 'எங்கள் தொலைநோக்கு',
    visionCardText:
      'ஒவ்வொரு விவசாயியும் அவர்கள் இருக்கும் இடம் பொருட்படுத்தாமல் சிறந்த வேளாண் நுண்ணறிவு மற்றும் சந்தை அணுகலைப் பெறும் எதிர்காலம்.',
    impactLabel: 'தாக்கம்',
    impactTitle: 'உண்மையான முடிவுகளுக்கு வடிவமைக்கப்பட்டது',
    impactNums: [
      { num: '5', suffix: '', label: 'தள தொகுதிகள்' },
      { num: '3', suffix: '', label: 'பயனர் பாத்திரங்கள்' },
      { num: '25', suffix: '+', label: 'இலங்கை மாவட்டங்கள்' },
      { num: '20', suffix: '+', label: 'பயன்பாட்டு பக்கங்கள்' },
    ],
    builtByLabel: 'உருவாக்கியவர்',
    contactLabel: 'தொடர்பு',
    contactTitle: 'தொடர்பு கொள்ளுங்கள்',
    contactSub: 'கேள்விகள் அல்லது கருத்துக்கள் உள்ளதா? SmartAgri குழுவை தொடர்பு கொள்ளுங்கள்.',
    contactEmail: 'மின்னஞ்சல்',
    contactProject: 'இடம்',
    contactProjectVal: 'இலங்கை',
    contactNote:
      'SmartAgri இலங்கை வேளாண்மையில் கவனம் செலுத்தும் ஒரு சிறிய குழுவால் உருவாக்கப்பட்டு பராமரிக்கப்படுகிறது.',
  },
};

const MODULES = [
  {
    icon: '🌱',
    en: {
      name: 'Crop Recommendation',
      desc: 'Suggests suitable crops using soil type, nutrient levels, climate, season, irrigation, and agro-zone inputs. Powered by a machine learning model with explainable AI output.',
    },
    si: {
      name: 'බෝග නිර්දේශය',
      desc: 'පාංශු වර්ගය, පෝෂක මට්ටම්, කාලගුණය, කන්නය, ජලය සැපයීම සහ කලාප දත්ත භාවිත කර සුදුසු බෝග යෝජනා කරයි.',
    },
    ta: {
      name: 'பயிர் பரிந்துரை',
      desc: 'மண் வகை, ஊட்டச்சத்து அளவுகள், காலநிலை, பருவகாலம், நீர்ப்பாசனம் மற்றும் வலய உள்ளீடுகளைப் பயன்படுத்தி பொருத்தமான பயிர்களைப் பரிந்துரைக்கிறது.',
    },
    ready: true,
  },
  {
    icon: '📋',
    en: {
      name: 'Crop Guidance',
      desc: 'Provides stage-wise farming guidance including growth stages, activities, fertilization schedule, irrigation, disease and pest management, and harvest information.',
    },
    si: {
      name: 'බෝග මාර්ගෝපදේශය',
      desc: 'වර්ධන අවධි, ක්‍රියාකාරකම්, පොහොර කාලසටහන, ජලය, රෝග සහ කෘමි කළමනාකරණය, සහ අස්වනු නෙළීමේ තොරතුරු ඇතුළු ක්‍රමවත් ගොවිතැන් මාර්ගෝපදේශය.',
    },
    ta: {
      name: 'பயிர் வழிகாட்டி',
      desc: 'வளர்ச்சி நிலைகள், நடவடிக்கைகள், உர அட்டவணை, நீர்ப்பாசனம், நோய் மற்றும் பூச்சி மேலாண்மை மற்றும் அறுவடை தகவல் உட்பட படிப்படியான விவசாய வழிகாட்டுதல்.',
    },
    ready: true,
  },
  {
    icon: '📊',
    en: {
      name: 'Yield & Price Estimation',
      desc: 'Estimates expected harvest quantity based on land size, crop type, and germination rate. Also calculates production cost, selling price, and expected profit margin.',
    },
    si: {
      name: 'අස්වැන්න සහ මිල ගණනය',
      desc: 'ඉඩම් ප්‍රමාණය, බෝග වර්ගය සහ බීජ පැළවීමේ අනුපාතය මත අපේක්ෂිත අස්වැන්න ගණනය කරයි. නිෂ්පාදන පිරිවැය, විකිණීමේ මිල සහ ලාභය ද ගණනය කරයි.',
    },
    ta: {
      name: 'மகசூல் & விலை மதிப்பீடு',
      desc: 'நில அளவு, பயிர் வகை மற்றும் முளைப்பு வீதத்தின் அடிப்படையில் எதிர்பார்க்கப்படும் மகசூலை மதிப்பிடுகிறது. உற்பத்தி செலவு, விற்பனை விலை மற்றும் லாபத்தையும் கணக்கிடுகிறது.',
    },
    ready: true,
  },
  {
    icon: '🌤️',
    en: {
      name: 'Weather Advice',
      desc: 'Fetches live weather data for Sri Lankan districts and provides farming-relevant advice including temperature, humidity, rainfall forecast, and field risk alerts.',
    },
    si: {
      name: 'කාලගුණ උපදෙස්',
      desc: 'ශ්‍රී ලාංකික දිස්ත්‍රික්ක සඳහා සජීවී කාලගුණ දත්ත ලබා ගෙන උෂ්ණත්වය, ආර්ද්‍රතාවය, වර්ෂාපතන අනාවැකිය සහ අවදානම් ඇඟවීම් ලබා දෙයි.',
    },
    ta: {
      name: 'வானிலை ஆலோசனை',
      desc: 'இலங்கை மாவட்டங்களுக்கான நேரடி வானிலை தரவை பெற்று வெப்பநிலை, ஈரப்பதம், மழை முன்னறிவிப்பு மற்றும் ஆபத்து எச்சரிக்கைகளை வழங்குகிறது.',
    },
    ready: true,
  },
  {
    icon: '🏪',
    en: {
      name: 'Crop Marketplace',
      desc: 'A full peer-to-peer trading platform connecting land owners and traders. Supports live crop listings, purchase request negotiation, order tracking, and complete transaction history.',
    },
    si: {
      name: 'ගොවිතැන් වෙළඳ වේදිකාව',
      desc: 'ඉඩම් හිමිකරුවන් සහ වෙළෙන්දන් සම්බන්ධ කරන සම්පූර්ණ P2P වෙළඳ වේදිකාවක්. සජීවී බෝග ලැයිස්තු, මිල ගනුදෙනු, ඇණවුම් කළමනාකරණය සහ ගනුදෙනු ඉතිහාසය.',
    },
    ta: {
      name: 'பயிர் சந்தை',
      desc: 'நில உரிமையாளர்கள் மற்றும் வணிகர்களை இணைக்கும் முழுமையான P2P வர்த்தக தளம். நேரடி பயிர் பட்டியல்கள், விலை பேரம், ஆர்டர் மேலாண்மை மற்றும் பரிவர்த்தனை வரலாறு.',
    },
    ready: true,
  },
];

const TEAM = [
  {
    name: 'Induwara Ihalavithana',
    role: 'Lead Developer',
    initial: 'I',
    photo: '/team/induwara.jpg',
    lead: true,
    built: [
      'Language Switcher',
      'Light & Dark Mode',
      'Crop Recommendation',
      'Crop Guidance',
      'Yield & Price Estimation',
      'Weather Forecast',
      'Admin Dashboard',
    ],
  },
  {
    name: 'Ravindu Tharusha',
    role: 'Land Owner Module',
    initial: 'R',
    photo: '/team/ravindu.jpg',
    built: [
      'LO Dashboard',
      'Farm Management',
      'Crop Tracking',
      'Cultivation Sessions',
      'Account Settings',
    ],
  },
  {
    name: 'Nuha Farook',
    role: 'Trader Module',
    initial: 'N',
    photo: '/team/nuha.jpg',
    built: [
      'Trader Dashboard',
      'Purchase Requests',
      'Order Management',
      'Transaction History',
      'Trader Help & Support',
    ],
  },
  {
    name: 'Dilini Samarawickrama',
    role: 'Marketplace',
    initial: 'D',
    photo: '/team/dilini.jpg',
    built: [
      'Marketplace UI',
      'Crop & Product Listings',
      'Buyer-Seller Negotiation',
      'Order Lifecycle',
      'Role-based Views',
    ],
  },
];

const TECH_STACK = [
  { icon: '⚛️', name: 'React 18', desc: 'Frontend framework' },
  { icon: '⚡', name: 'Vite', desc: 'Build tool & HMR' },
  { icon: '🐍', name: 'FastAPI', desc: 'Backend REST API' },
  { icon: '🐘', name: 'PostgreSQL', desc: 'Relational database' },
  { icon: '🤖', name: 'Scikit-learn', desc: 'ML crop model' },
  { icon: '🌐', name: 'Open-Meteo', desc: 'Live weather data' },
  { icon: '🎨', name: 'Tailwind CSS', desc: 'UI utility classes' },
  { icon: '🔗', name: 'SQLAlchemy', desc: 'ORM & migrations' },
];

export default function About({ lang }) {
  const t = ABOUT_T[lang] || ABOUT_T.en;

  return (
    <div className="page-wrapper">
      <div className="about-page">
        {/* ── Hero ── */}
        <div className="about-hero">
          <div className="about-hero-inner">
            <div className="about-hero-badge">🌾 {t.heroBadge}</div>
            <h1 className="about-hero-title">{t.heroTitle}</h1>
            <p className="about-hero-sub">{t.heroSub}</p>
          </div>
        </div>
        <div className="about-hero-wave" />

        <div className="about-body">
          {/* ── Mission & Vision ── */}
          <section className="about-section about-mission-section">
            <div className="about-section-label">{t.missionLabel}</div>
            <h2 className="about-section-title">{t.missionTitle}</h2>
            <p className="about-section-sub">{t.missionSub}</p>
            <div className="about-mv-grid">
              <div className="about-mv-card about-mv-card--mission">
                <div className="about-mv-icon">🎯</div>
                <h3 className="about-mv-title">{t.missionCardTitle}</h3>
                <p className="about-mv-text">{t.missionCardText}</p>
              </div>
              <div className="about-mv-card about-mv-card--vision">
                <div className="about-mv-icon">🔭</div>
                <h3 className="about-mv-title">{t.visionCardTitle}</h3>
                <p className="about-mv-text">{t.visionCardText}</p>
              </div>
            </div>
          </section>

          {/* ── Impact Numbers ── */}
          <section className="about-section about-impact-section">
            <div className="about-section-label">{t.impactLabel}</div>
            <h2 className="about-section-title">{t.impactTitle}</h2>
            <div className="about-impact-grid">
              {t.impactNums.map((item, i) => (
                <div
                  key={i}
                  className="about-impact-card"
                  style={{ animationDelay: `${i * 0.08}s` }}
                >
                  <div className="about-impact-num">
                    {item.num}
                    <span className="about-impact-suffix">{item.suffix}</span>
                  </div>
                  <div className="about-impact-label">{item.label}</div>
                </div>
              ))}
            </div>
          </section>

          {/* ── Problem + Solution ── */}
          <div className="about-ps-grid">
            <div className="about-ps-card about-ps-card--problem">
              <div className="about-ps-icon">⚠️</div>
              <h2 className="about-ps-title">{t.problemTitle}</h2>
              <p className="about-ps-text">{t.problemText}</p>
            </div>
            <div className="about-ps-card about-ps-card--solution">
              <div className="about-ps-icon">✅</div>
              <h2 className="about-ps-title">{t.solutionTitle}</h2>
              <p className="about-ps-text">{t.solutionText}</p>
            </div>
          </div>

          {/* ── Modules ── */}
          <section className="about-section">
            <div className="about-section-label">{t.sysLabel}</div>
            <h2 className="about-section-title">{t.modulesTitle}</h2>
            <p className="about-section-sub">{t.modulesSub}</p>

            <div className="about-modules">
              {MODULES.map((mod, i) => {
                const content = mod[lang] || mod.en;
                return (
                  <div key={i} className="about-module-card">
                    <div className="about-module-top">
                      <div className="about-module-icon">{mod.icon}</div>
                      <div className="about-module-title">{content.name}</div>
                    </div>
                    <p className="about-module-desc">{content.desc}</p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── Team ── */}
          <section className="about-section">
            <div className="about-section-label">{t.teamLabel}</div>
            <h2 className="about-section-title">{t.teamTitle}</h2>
            <p className="about-section-sub">{t.teamSub}</p>

            <div className="about-team-grid">
              {TEAM.map((member, i) => (
                <div key={i} className={`about-team-card${member.lead ? ' about-team-lead' : ''}`}>
                  <div
                    className={`about-team-avatar${member.lead ? ' about-team-avatar--lead' : ''}`}
                  >
                    {member.photo ? (
                      <img
                        src={member.photo}
                        alt={member.name}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          borderRadius: '50%',
                        }}
                      />
                    ) : (
                      member.initial
                    )}
                  </div>
                  <div className="about-team-name">{member.name}</div>
                  <div className="about-team-role">{teamRoleLabel(member.role, lang)}</div>
                  {member.built && (
                    <div className="about-team-chips">
                      {member.built.map((chip, j) => (
                        <span key={j} className="about-team-chip">
                          {aboutWord(chip, lang)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* ── Tech Stack ── */}
          <section className="about-section">
            <div className="about-section-label">{t.stackLabel}</div>
            <h2 className="about-section-title">{t.techTitle}</h2>
            <p className="about-section-sub">{t.techSub}</p>

            <div className="about-tech-grid">
              {TECH_STACK.map((tech, i) => (
                <div key={i} className="about-tech-card">
                  <div className="about-tech-icon">{tech.icon}</div>
                  <div className="about-tech-name">{tech.name}</div>
                  <div className="about-tech-desc">{aboutWord(tech.desc, lang)}</div>
                </div>
              ))}
            </div>
          </section>

          {/* ── Contact ── */}
          <section id="contact" className="about-section about-contact-section">
            <div className="about-section-label">{t.contactLabel}</div>
            <h2 className="about-section-title">{t.contactTitle}</h2>
            <p className="about-section-sub">{t.contactSub}</p>

            <div className="about-contact-grid">
              <div className="about-contact-card">
                <div className="about-contact-icon">📧</div>
                <div className="about-contact-label">{t.contactEmail}</div>
                <a className="about-contact-value" href="mailto:admin.smartagri@gmail.com">
                  admin.smartagri
                  <wbr />
                  @gmail.com
                </a>
              </div>
              <div className="about-contact-card">
                <div className="about-contact-icon">📍</div>
                <div className="about-contact-label">{t.contactProject}</div>
                <div className="about-contact-value">{t.contactProjectVal}</div>
              </div>
              <div className="about-contact-card">
                <div className="about-contact-icon">💬</div>
                <div className="about-contact-label">GitHub</div>
                <div className="about-contact-value">SmartAgri</div>
              </div>
            </div>
            <p className="about-contact-note">{t.contactNote}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
