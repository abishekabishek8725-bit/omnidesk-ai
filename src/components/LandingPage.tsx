import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Columns3,
  FileText,
  FolderKanban,
  GitMerge,
  MessageSquare,
  Users,
} from 'lucide-react';
import type { LegalDocId } from '../types';
import { LegalModal } from './LegalModal';
import { OmniDeskLogo } from './OmniDeskLogo';

interface LandingPageProps {
  onLaunch: () => void;
  isSigningIn: boolean;
  authError: string | null;
  isAuthenticated: boolean;
}

const FAQS = [
  {
    q: 'How is AI Council different from a standard single-model chat?',
    a: 'Every Council request runs four independent specialist calls in parallel—Systems Architect, Lead Developer, Product Designer, and Critical Reviewer—followed by a separate Synthesis Chair call that combines their answers, surfaces disagreements, and highlights unresolved uncertainties.',
  },
  {
    q: 'Can I compare multiple models on the same prompt?',
    a: 'Yes. Open Multi-Model Comparison, pick two or three configured models, and submit one prompt. OmniDesk executes the calls in parallel, displays each response side by side with token and latency stats, and summarizes agreements and differences.',
  },
  {
    q: 'How are uploaded PDF and text documents handled?',
    a: 'Uploaded files are processed strictly on the server. PDF content is extracted via Gemini multimodal parsing and text files are indexed directly in PostgreSQL. Questions answered in Document Intelligence are grounded in your uploaded content only.',
  },
  {
    q: 'Can teams collaborate inside OmniDesk AI?',
    a: 'Yes. Create a shared Multiplayer AI Room, share the generated invite code with teammates, manage editor or viewer permissions, and collaborate live over WebSockets with shared AI responses stored in PostgreSQL.',
  },
];

const HERO_IMG = '/src/assets/images/hero_omnidesk_workspace_1798298209878.jpg';
const COUNCIL_IMG = '/src/assets/images/council_synthesis_visual_1798298210448.jpg';
const DOCS_IMG = '/src/assets/images/docs_intelligence_visual_1798298210421.jpg';

export function LandingPage({
  onLaunch,
  isSigningIn,
  authError,
  isAuthenticated,
}: LandingPageProps) {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroFailed, setHeroFailed] = useState(false);
  const [councilFailed, setCouncilFailed] = useState(false);
  const [docsFailed, setDocsFailed] = useState(false);
  const [legalDoc, setLegalDoc] = useState<LegalDocId | null>(null);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#09090f] dark:text-slate-100">
      {/* Three-zone Top Navigation Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-white/10 bg-slate-50/90 dark:bg-[#09090f]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="inline-flex items-center gap-2.5 text-base font-display font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <OmniDeskLogo size={26} />
            <span>OmniDesk AI</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#council" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              AI Council
            </a>
            <a href="#pricing" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Pricing
            </a>
            <a href="#faq" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={onLaunch}
              disabled={isSigningIn}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white hover:from-indigo-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {isSigningIn
                ? 'Signing in…'
                : isAuthenticated
                  ? 'Open Workspace'
                  : 'Get Started'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="max-w-7xl mx-auto px-6 pt-16 pb-20 lg:pt-20 lg:pb-28">
          <div className="grid lg:grid-cols-12 gap-12 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-indigo-600 dark:text-indigo-400 mb-4">
                One Workspace · Multiple Minds · Unlimited Possibilities
              </p>
              <h1
                className="font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08]"
                style={{ fontSize: 'clamp(2.4rem, 4.4vw, 3.85rem)', textWrap: 'balance' }}
              >
                Think with multiple AI models in one place
              </h1>
              <p className="mt-6 text-base lg:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
                Chat with streaming responses, compare up to three models side by side,
                convene a four-specialist AI Council, query uploaded PDFs, and collaborate
                with your team in live rooms—all backed by your private PostgreSQL workspace.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onLaunch}
                  disabled={isSigningIn}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-gradient-to-r from-indigo-600 to-blue-600 text-white text-sm font-semibold hover:from-indigo-500 hover:to-blue-500 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  <span>
                    {isSigningIn
                      ? 'Connecting Google Account…'
                      : isAuthenticated
                        ? 'Enter OmniDesk Workspace'
                        : 'Continue with Google'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#council"
                  className="inline-flex items-center px-5 py-3 rounded-lg border border-slate-300 dark:border-white/15 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
                >
                  Explore AI Council
                </a>
              </div>

              {authError && (
                <p className="mt-4 text-sm text-rose-600 dark:text-rose-400" role="alert">
                  {authError}
                </p>
              )}

              <div className="mt-10 pt-6 border-t border-slate-200 dark:border-white/10 grid grid-cols-3 gap-6 max-w-md">
                <div>
                  <div className="font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                    4+
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Live Gemini tiers
                  </div>
                </div>
                <div>
                  <div className="font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                    3-way
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Parallel compare
                  </div>
                </div>
                <div>
                  <div className="font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white">
                    4 + 1
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Council agents
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] lg:min-h-[430px] rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#0d1018]">
                {!heroFailed ? (
                  <img
                    src={HERO_IMG}
                    alt="OmniDesk AI multi-panel command workspace"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950">
                    <OmniDeskLogo size={72} />
                  </div>
                )}
                <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/80 via-black/35 to-transparent flex items-end p-6">
                  <p className="text-sm text-slate-200 font-medium">
                    Streaming chat, parallel model comparison, and real-time rooms from one command desk.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Asymmetric Grid */}
        <section id="capabilities" className="max-w-7xl mx-auto px-6 py-20 border-t border-slate-200 dark:border-white/10">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              Built for research, engineering, and team decisions
            </h2>
            <p className="mt-3 text-slate-600 dark:text-slate-400 text-base">
              Every capability runs through real server-side APIs and persists securely inside your account.
            </p>
          </div>

          <div className="grid md:grid-cols-12 gap-5">
            <article className="md:col-span-7 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-7 flex flex-col justify-between">
              <div>
                <MessageSquare className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mb-4" />
                <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  01. Streaming Multi-Model Workspace
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-xl">
                  Switch models per conversation, attach project-specific instructions, render
                  tables and syntax-clean code blocks, copy snippets instantly, and regenerate
                  answers with one click.
                </p>
              </div>
              <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
                SSE Streaming · History Persistence · Token &amp; Cost Logs
              </p>
            </article>

            <article className="md:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-7">
              <Columns3 className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-4" />
              <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                02. Side-by-Side Comparison
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Run up to three models simultaneously on one prompt. Inspect latency,
                agreements, and factual differences in structured columns.
              </p>
            </article>

            <article className="md:col-span-5 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] overflow-hidden flex flex-col">
              <div className="h-44 overflow-hidden bg-slate-900">
                {!docsFailed ? (
                  <img
                    src={DOCS_IMG}
                    alt="Layered translucent document intelligence sheets"
                    referrerPolicy="no-referrer"
                    onError={() => setDocsFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-slate-800 to-indigo-950" />
                )}
              </div>
              <div className="p-7 flex-1">
                <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400 mb-3" />
                <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  03. Document Intelligence
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Upload PDF, Markdown, TXT, CSV, or code files. Extract content cleanly and
                  ask questions grounded directly in your uploaded text.
                </p>
              </div>
            </article>

            <article className="md:col-span-4 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-7">
              <FolderKanban className="w-5 h-5 text-violet-600 dark:text-violet-400 mb-4" />
              <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                04. Structured AI Projects
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Group related conversations under custom system instructions so every answer
                respects your codebase, tone, or research scope.
              </p>
            </article>

            <article className="md:col-span-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119] p-7">
              <Users className="w-5 h-5 text-blue-600 dark:text-blue-400 mb-4" />
              <h3 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                05. Multiplayer Rooms
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                Invite teammates with a room code, collaborate live over WebSockets, and invoke
                shared AI replies together.
              </p>
            </article>
          </div>
        </section>

        {/* Signature Feature: AI Council */}
        <section id="council" className="max-w-7xl mx-auto px-6 py-20 border-t border-slate-200 dark:border-white/10">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#0d1018] min-h-[280px]">
              {!councilFailed ? (
                <img
                  src={COUNCIL_IMG}
                  alt="Four glass prisms refracting into one unified beam"
                  referrerPolicy="no-referrer"
                  onError={() => setCouncilFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950" />
              )}
            </div>

            <div className="lg:col-span-6 flex flex-col justify-center">
              <div className="inline-flex items-center gap-2 text-sm font-medium text-indigo-600 dark:text-indigo-400 mb-3">
                <GitMerge className="w-4 h-4" />
                <span>Signature Capability</span>
              </div>
              <h2 className="font-display text-3xl lg:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                Meet the AI Council
              </h2>
              <p className="mt-4 text-slate-600 dark:text-slate-300 leading-relaxed">
                For high-stakes architecture, product plans, or technical specs, a single model
                pass misses blind spots. OmniDesk sends your prompt to four specialist roles
                independently, then runs a synthesis call that resolves trade-offs and flags
                disagreements honestly.
              </p>

              <div className="mt-8 grid sm:grid-cols-2 gap-x-8 gap-y-5">
                <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    Systems Architect
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Boundaries, schemas, scaling paths, and core technical risks.
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    Lead Developer
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Production code structure, API contracts, and edge cases.
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    Product Designer
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    User flows, clarity, accessibility, and interaction polish.
                  </p>
                </div>
                <div className="pt-3 border-t border-slate-200 dark:border-white/10">
                  <h3 className="font-display font-semibold text-sm text-slate-900 dark:text-white">
                    Critical Reviewer
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    Security pitfalls, missing requirements, and verification checks.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Pricing Section */}
        <section id="pricing" className="max-w-7xl mx-auto px-6 py-20 border-t border-slate-200 dark:border-white/10">
          <div className="max-w-xl mb-12">
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Transparent plans for individuals and teams
            </h2>
            <p className="mt-2.5 text-slate-600 dark:text-slate-400 text-sm">
              Start free with full workspace access, then scale seats and shared rooms as your team grows.
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                name: 'Starter',
                audience: 'For students and solo explorers',
                price: '$0',
                cadence: '/ month',
                features: [
                  'Streaming multi-model chat',
                  'Up to 3 active projects',
                  'Side-by-side 2-model comparison',
                  'Personal PostgreSQL history',
                ],
                cta: 'Start Free',
                featured: false,
              },
              {
                name: 'Pro',
                audience: 'For developers, creators, and analysts',
                price: '$24',
                cadence: '/ month',
                features: [
                  'Unlimited projects & instructions',
                  '3-model parallel comparison',
                  'Full 4 + 1 AI Council synthesis',
                  'PDF & text Document Intelligence',
                ],
                cta: 'Launch Pro Workspace',
                featured: true,
              },
              {
                name: 'Team',
                audience: 'For product and engineering groups',
                price: '$59',
                cadence: '/ seat / month',
                features: [
                  'Multiplayer AI Rooms with WebSockets',
                  'Owner, editor, and viewer permissions',
                  'OpenRouter gateway support',
                  'Workspace usage & cost reporting',
                ],
                cta: 'Open Team Workspace',
                featured: false,
              },
            ].map((plan) => (
              <div
                key={plan.name}
                className={`rounded-2xl border p-7 flex flex-col justify-between ${
                  plan.featured
                    ? 'border-indigo-500/70 bg-white dark:bg-[#131524]'
                    : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#101119]'
                }`}
              >
                <div>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {plan.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{plan.audience}</p>
                  <div className="mt-6 flex items-baseline gap-1.5">
                    <span className="font-display text-4xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {plan.price}
                    </span>
                    <span className="text-sm text-slate-500 dark:text-slate-400">
                      {plan.cadence}
                    </span>
                  </div>
                  <ul className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                    {plan.features.map((item) => (
                      <li key={item} className="pt-2.5 border-t border-slate-100 dark:border-white/5 first:border-0 first:pt-0">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onLaunch}
                  className={`mt-8 w-full py-2.5 px-4 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                    plan.featured
                      ? 'bg-gradient-to-r from-indigo-600 to-blue-600 text-white hover:from-indigo-500 hover:to-blue-500'
                      : 'border border-slate-300 dark:border-white/15 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5'
                  }`}
                >
                  {plan.cta}
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="max-w-4xl mx-auto px-6 py-20 border-t border-slate-200 dark:border-white/10">
          <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-10">
            Frequently asked questions
          </h2>
          <div className="divide-y divide-slate-200 dark:divide-white/10 border-t border-b border-slate-200 dark:border-white/10">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                  >
                    <span className="font-display font-semibold text-base text-slate-900 dark:text-white">
                      {item.q}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-white/10 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <OmniDeskLogo size={18} />
            <span className="font-display font-semibold text-slate-700 dark:text-slate-200">
              OmniDesk AI
            </span>
            <span aria-hidden="true">·</span>
            <span>One Workspace. Multiple Minds.</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-5">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white">
              Capabilities
            </a>
            <a href="#council" className="hover:text-slate-900 dark:hover:text-white">
              AI Council
            </a>
            <a href="#pricing" className="hover:text-slate-900 dark:hover:text-white">
              Pricing
            </a>
            <button
              type="button"
              onClick={() => setLegalDoc('privacy')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => setLegalDoc('terms')}
              className="hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Terms
            </button>
          </div>
        </div>
      </footer>
      {legalDoc && <LegalModal docId={legalDoc} onClose={() => setLegalDoc(null)} />}
    </div>
  );
}
