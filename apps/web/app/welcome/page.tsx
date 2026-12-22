import type { Metadata } from 'next'
import { WelcomePage } from './welcome-page'
export const metadata:Metadata={title:'Companion · 从一次相遇开始',description:'认识一位 AI 伙伴，从日常闲聊、心情分享或一个新的故事开始。'}
export default function Page(){return <WelcomePage/>}
