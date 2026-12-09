// Help for visitors: where each tool is, how to get an account, and how to reach us.
import { Link, useOutletContext } from 'react-router';
import { LogIn, ShoppingBasket, UserPlus } from 'lucide-react';
import { TOOLS, toolText } from '../data/tools';
import { HELP_CONTACT_CHANNELS } from '../data/translations';
import '../styles/tool-ui.css';

const T = {
  en: {
    title: 'Help',
    intro: 'Choose what you want to do. On each tool, the Need Help button shows you around.',
    tools: 'Farm tools',
    account: 'Your account',
    market: 'Marketplace',
    marketDesc: 'Buy and sell crops and supplies.',
    register: 'Register',
    registerDesc: 'Create a Land Owner or Trader account.',
    login: 'Login',
    loginDesc: 'Your dashboard has its own Help page.',
    contact: 'Contact Us',
    added:
      'Did an administrator create your account from a list? Log in with the password you were given, then choose your own before you continue.',
  },
  si: {
    title: 'උදව්',
    intro: 'ඔබට කිරීමට අවශ්‍ය දේ තෝරන්න. සෑම මෙවලමකම "උදව් අවශ්‍යද?" බොත්තම ඔබට මඟ පෙන්වයි.',
    tools: 'ගොවිතැන් මෙවලම්',
    account: 'ඔබේ ගිණුම',
    market: 'වෙළඳසැල',
    marketDesc: 'බෝග සහ සැපයුම් මිලදී ගන්න, විකුණන්න.',
    register: 'ලියාපදිංචි වන්න',
    registerDesc: 'ඉඩම් හිමිකරු හෝ වෙළෙන්දා ගිණුමක් සාදන්න.',
    login: 'පිවිසෙන්න',
    loginDesc: 'ඔබේ ඩැෂ්බෝඩ් එකේ තමන්ගේම උදව් පිටුවක් ඇත.',
    contact: 'සම්බන්ධ කරගන්න',
    added:
      'පරිපාලකයෙකු ලැයිස්තුවකින් ඔබේ ගිණුම සෑදුවාද? ඔබට දුන් මුරපදයෙන් පිවිසෙන්න, ඉන්පසු ඉදිරියට යාමට පෙර ඔබේම මුරපදයක් තෝරන්න.',
  },
  ta: {
    title: 'உதவி',
    intro: 'நீங்கள் செய்ய விரும்புவதைத் தேர்ந்தெடுங்கள். ஒவ்வொரு கருவியிலும் "உதவி வேண்டுமா?" பொத்தான் வழிகாட்டும்.',
    tools: 'பண்ணைக் கருவிகள்',
    account: 'உங்கள் கணக்கு',
    market: 'சந்தை',
    marketDesc: 'பயிர்களையும் பொருட்களையும் வாங்கலாம், விற்கலாம்.',
    register: 'பதிவு செய்',
    registerDesc: 'நில உரிமையாளர் அல்லது வணிகர் கணக்கை உருவாக்குங்கள்.',
    login: 'உள்நுழை',
    loginDesc: 'உங்கள் டாஷ்போர்டில் அதற்கான உதவிப் பக்கம் உள்ளது.',
    contact: 'தொடர்பு',
    added:
      'நிர்வாகி ஒரு பட்டியலிலிருந்து உங்கள் கணக்கை உருவாக்கினாரா? உங்களுக்குத் தரப்பட்ட கடவுச்சொல்லால் உள்நுழையுங்கள், பிறகு தொடர்வதற்கு முன் உங்கள் சொந்தக் கடவுச்சொல்லைத் தேர்ந்தெடுங்கள்.',
  },
};

function Card({ to, Icon, name, desc }) {
  return (
    <Link to={to} className="phelp__card">
      <span className="phelp__icon">
        <Icon size={22} />
      </span>
      <span>
        <strong>{name}</strong>
        <small>{desc}</small>
      </span>
    </Link>
  );
}

export default function PublicHelpPage() {
  const { lang } = useOutletContext();
  const t = T[lang] || T.en;
  const email = (HELP_CONTACT_CHANNELS[lang] || HELP_CONTACT_CHANNELS.en)[0];

  return (
    <div className="phelp">
      <header className="phelp__head">
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
      </header>
      <h2>{t.tools}</h2>
      <div className="phelp__grid">
        {TOOLS.map((tool) => {
          const text = toolText(tool, lang);
          return (
            <Card
              key={tool.key}
              to={tool.path}
              Icon={tool.Icon}
              name={text.name}
              desc={text.desc}
            />
          );
        })}
        <Card to="/marketplace" Icon={ShoppingBasket} name={t.market} desc={t.marketDesc} />
      </div>
      <h2>{t.account}</h2>
      <div className="phelp__grid">
        <Card to="/register" Icon={UserPlus} name={t.register} desc={t.registerDesc} />
        <Card to="/login" Icon={LogIn} name={t.login} desc={t.loginDesc} />
      </div>
      <p className="phelp__mail">{t.added}</p>
      {/* h3: the footer's h4 headings follow, and levels must not be skipped. */}
      <h3>{t.contact}</h3>
      <p className="phelp__mail">
        {email.icon} <a href={`mailto:${email.value}`}>{email.value}</a>
      </p>
    </div>
  );
}
