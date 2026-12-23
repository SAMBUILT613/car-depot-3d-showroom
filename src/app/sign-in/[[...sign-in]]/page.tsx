import { SignIn } from "@clerk/nextjs";

export const metadata = { title: "Sign in to ENES Properties" };

export default function MemberSignInPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F2F5F0] px-4 py-12">
      <section className="w-full max-w-md rounded-[18px] border border-[#D8E4D9] bg-[#FFFFFF] p-6 sm:p-8">
        <p className="text-center text-[12px] font-extrabold uppercase tracking-[.16em] text-[#1F7748]">Your ENES account</p>
        <h1 className="mt-2 text-center text-[25px] font-extrabold tracking-[-.05em] text-[#0B2117]">Welcome back.</h1>
        <p className="mb-6 mt-2 text-center text-[13px] leading-6 text-[#5E7064]">Sign in to manage your listings, saved properties and service enquiries.</p>
        <SignIn path="/sign-in" routing="path" signUpUrl="/sign-up" forceRedirectUrl="/dashboard" />
      </section>
    </main>
  );
}
