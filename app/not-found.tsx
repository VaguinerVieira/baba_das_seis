import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4">
      <div className="bg-white rounded-3xl p-8 max-w-md w-full text-center shadow-xl border border-gray-100">
        <h2 className="text-4xl font-black text-[#002874] mb-2">404</h2>
        <h3 className="text-lg font-bold text-gray-800 mb-2">Página não encontrada</h3>
        <p className="text-sm text-gray-500 mb-6">A página que você está procurando não existe ou foi movida.</p>
        <Link 
          href="/"
          className="inline-flex items-center justify-center px-6 py-3 bg-[#002874] text-white font-bold rounded-xl shadow-md hover:bg-[#001d54] transition-all"
        >
          Voltar ao Início
        </Link>
      </div>
    </div>
  );
}
