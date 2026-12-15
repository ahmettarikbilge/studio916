import {chatGPTSignInPath,chatGPTSignOutPath} from './chatgpt-auth'
import Studio from './Studio'
export default function Page(){
 return <Studio login={chatGPTSignInPath('/?panel=1')} logout={chatGPTSignOutPath('/')}/>
}
