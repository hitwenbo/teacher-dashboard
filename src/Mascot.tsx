import { useState } from 'react'
import { MASCOT_SRC } from './lib'

/** 企鹅老师。图片放在 public/penguin.png;文件不存在时显示 🐧 表情。 */
export default function Mascot() {
  const [failed, setFailed] = useState(false)
  return failed
    ? <div className="mascot-emoji">🐧</div>
    : <img className="mascot" src={MASCOT_SRC} alt="企鹅老师" onError={() => setFailed(true)} />
}
