import type { Metadata } from "next";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";

export const metadata: Metadata = {
  title: "Delete your ENES account",
  description: "How to delete your ENES Properties account and what happens to your data.",
};

export default function DeleteAccountPage() {
  return (
    <div className="flex min-h-screen flex-col bg-paper-50">
      <Header />
      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-12">
        <h1 className="text-[30px] font-bold text-ink-900 mb-6">Delete your ENES account</h1>
        <div className="rounded-card border border-line-200 bg-white p-8 space-y-5 text-[15px] text-muted-600">
          <section className="space-y-2">
            <h2 className="text-[18px] font-semibold text-ink-900">In the ENES app</h2>
            <p>Open the app, sign in, go to the Account tab and choose <strong>Delete account</strong>. Confirm when asked. Your account is deleted immediately.</p>
          </section>
          <section className="space-y-2">
            <h2 className="text-[18px] font-semibold text-ink-900">By email</h2>
            <p>If you cannot sign in, email <a className="underline" href="mailto:enespropertyrealtors@gmail.com">enespropertyrealtors@gmail.com</a> from the address on your account with the subject &ldquo;Delete my account&rdquo;. We aim to complete requests within 30 days.</p>
          </section>
          <section className="space-y-2">
            <h2 className="text-[18px] font-semibold text-ink-900">What is deleted</h2>
            <p>Your sign-in, name, email address, phone number, profile photo, saved listings, saved searches, notifications, property requests and seller or professional profiles. Your listings are taken off the marketplace and the contact details on them are removed.</p>
          </section>
          <section className="space-y-2">
            <h2 className="text-[18px] font-semibold text-ink-900">What we keep</h2>
            <p>Messages you sent are kept so the other person&rsquo;s conversation history stays intact, but your name is replaced with &ldquo;Deleted user&rdquo;. We also keep security and moderation records that we need to prevent fraud and abuse and to meet legal obligations.</p>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
