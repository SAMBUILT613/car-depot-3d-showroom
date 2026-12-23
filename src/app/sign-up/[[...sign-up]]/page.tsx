import { SignUp } from "@clerk/nextjs";

export const metadata = { title: "Create an ENES account" };

export default function MemberSignUpPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F2F5F0] px-4 py-12">
      <section className="w-full max-w-md rounded-[18px] border border-[#D8E4D9] bg-[#FFFFFF] p-6 sm:p-8">
        <p className="text-center text-[12px] font-extrabold uppercase tracking-[.16em] text-[#1F7748]">Join ENES</p>
        <h1 className="mt-2 text-center text-[25px] font-extrabold tracking-[-.05em] text-[#0B2117]">Create your account.</h1>
        <p className="mb-6 mt-2 text-center text-[13px] leading-6 text-[#5E7064]">Save listings, contact sellers and manage your submissions.</p>
        <SignUp path="/sign-up" routing="path" signInUrl="/sign-in" forceRedirectUrl="/dashboard" />
      </section>
    </main>
  );
}
