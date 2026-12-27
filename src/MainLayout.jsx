import AIChatWidget from './components/layout/LazyChatWidget'
import PageOutlet from './components/layout/PageOutlet'
import Navbar from './components/layout/Navbar'
import Sidebar from './components/layout/Sidebar'

const MainLayout = () => {
  return (
    <div>
      <Navbar />
      <div className='flex'>
      <aside ><Sidebar /></aside>
      <main className='px-5 py-2'>
        <PageOutlet />
      </main>
      </div>
        <AIChatWidget />
    </div>
  )
}

export default MainLayout