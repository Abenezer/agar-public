import { AgentPlayground } from '@payroll/agent-ui'

export interface LandingPageProps {
  onNavigate?: (to: string) => void
}

export default function LandingPage({ onNavigate }: LandingPageProps) {
  return (
    <main className="landing">
      <div className="landingGlow landingGlowOne" aria-hidden="true" />
      <div className="landingGlow landingGlowTwo" aria-hidden="true" />

      <section className="landingHero">
        <p className="landingEyebrow">Public payroll estimator</p>
        <h1 className="landingTitle">Instant answers for payroll scenarios.</h1>
        <p className="landingCopy">
          Pick a ready-made scenario or describe your own. Every answer comes
          with a clear breakdown you can scan at a glance.
        </p>
      </section>

      <div className="landingWidget">
        <AgentPlayground />
      </div>

      <p className="landingFooter">
        <a
          href="/chat"
          onClick={(event) => {
            if (!onNavigate) return
            event.preventDefault()
            onNavigate('/chat')
          }}
        >
          Developer chat →
        </a>
      </p>
    </main>
  )
}
