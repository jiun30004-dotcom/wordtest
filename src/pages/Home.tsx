import { Header } from '../components/ui'
import { Greeting, StreakCard } from '../components/Progress'
import ResumeCard from '../components/ResumeCard'
import type { Route } from '../App'

export default function Home({ go }: { go: (r: Route) => void }) {
  return (
    <>
      <Header
        title="써보카"
        logo={<img src={`${import.meta.env.BASE_URL}icon-192.png`} alt="" aria-hidden className="w-8 h-8 rounded-[10px] shadow-sm shrink-0" />}
      />
      <div className="max-w-4xl mx-auto px-5 sm:px-6 py-6 sm:py-8 space-y-6">
        <Greeting onSettings={() => go({ n: 'settings' })} />
        <StreakCard />
        <ResumeCard go={go} />
      </div>
    </>
  )
}
