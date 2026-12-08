import Image from "next/image";
import Link from "next/link";

/** Contact for privacy and deletion requests. The client must confirm this mailbox exists before store submission. */
export const PRIVACY_EMAIL = "privacy@roadaid.ng";

/** Plain page shell for the privacy policy and account-deletion pages the store listings link to. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f5f6f4] text-[#202225]">
      <header className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-6">
        <Link href="/" className="flex items-center gap-3">
          <Image src="/roadaid-mark.svg" alt="" width={34} height={34} />
          <span className="font-black">RoadAid</span>
        </Link>
      </header>
      <article className="mx-auto max-w-3xl px-5 pb-20 leading-7 [&_h2]:mt-9 [&_h2]:text-xl [&_h2]:font-black [&_li]:ml-5 [&_li]:list-disc [&_p]:mt-3 [&_ul]:mt-3">
        <h1 className="text-4xl font-black tracking-tight">{title}</h1>
        <p className="text-sm text-slate-600">Last updated {updated}</p>
        {children}
      </article>
    </main>
  );
}
