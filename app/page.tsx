import {adminSignInPath,adminSignOutPath} from './admin-auth'
import Studio from './Studio'
export default function Page(){
 return <Studio login={adminSignInPath('/?panel=1')} logout={adminSignOutPath('/')}/>
}
