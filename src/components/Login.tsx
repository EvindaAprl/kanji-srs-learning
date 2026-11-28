import { Link } from 'react-router-dom';
import { AuthForm } from './AuthModal';

export default function Login() {
  return (
    <div className="min-h-screen bg-[#0B0E17] text-slate-100 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md mb-4 flex items-center justify-between px-1">
        <Link
          to="/"
          className="text-xl font-bold tracking-tight bg-gradient-to-r from-blue-400 to-indigo-400 bg-clip-text text-transparent hover:opacity-90 transition-opacity"
        >
          Kotoji
        </Link>
        <Link
          to="/"
          className="text-xs text-[#94A3B8] hover:text-white transition-colors"
        >
          ← Beranda
        </Link>
      </div>
      <div className="w-full max-w-md bg-[#111624] border border-white/15 rounded-2xl p-6 sm:p-8 shadow-2xl">
        <AuthForm initialMode="login" />
      </div>
    </div>
  );
}
