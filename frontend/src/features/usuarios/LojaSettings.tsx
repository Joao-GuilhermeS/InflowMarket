import { useState } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { supabase } from '../../lib/supabase'
export function LojaSettings({tenantId}:{tenantId:string}) {
 const [open,setOpen]=useState(false), [msg,setMsg]=useState(''), [logo,setLogo]=useState<string|null>(null)
 const [key,setKey]=useState(''), [name,setName]=useState(''), [city,setCity]=useState('')
 async function load(){const {data,error}=await supabase.from('tenant').select('logo_url,pix_key,pix_receiver_name,pix_city').eq('id',tenantId).single(); if(error){setMsg(error.message);return} setLogo(data.logo_url);setKey(data.pix_key||'');setName(data.pix_receiver_name||'');setCity(data.pix_city||'');setOpen(true)}
 async function upload(file?:File){if(!file)return; if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2097152){setMsg('Use PNG, JPEG ou WebP de até 2 MB.');return}
 const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg', path=tenantId+'/logo-'+crypto.randomUUID()+'.'+ext
 setLogo(URL.createObjectURL(file))
 const {error}=await supabase.storage.from('store-assets').upload(path,file)
 if(error){setMsg(error.message);return} setLogo(supabase.storage.from('store-assets').getPublicUrl(path).data.publicUrl);setMsg('Imagem enviada. Salve as configurações.') }
 async function save(){if(logo?.startsWith('blob:'))return; const {error}=await supabase.from('tenant').update({logo_url:logo,pix_key:key.trim()||null,pix_receiver_name:name.trim()||null,pix_city:city.trim()||null}).eq('id',tenantId);setMsg(error?.message||'Configurações salvas. Atualize a página para aplicar a logo.')}
 return <section className="fin-panel p-4"><button onClick={()=>void load()}>Configurações da loja</button>{open&&<div className="grid gap-3 mt-3"><strong>Logo da Empresa</strong>{logo&&<img src={logo} alt="Pré-visualização da logo" className="h-16 w-32 object-contain"/>}<label><ImagePlus size={16}/> Substituir logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>void upload(e.target.files?.[0])}/></label><button onClick={()=>setLogo(null)}><Trash2 size={16}/> Remover logo</button><label>Chave PIX<input value={key} onChange={e=>setKey(e.target.value)}/></label><label>Nome do recebedor<input maxLength={25} value={name} onChange={e=>setName(e.target.value)}/></label><label>Cidade PIX<input maxLength={15} value={city} onChange={e=>setCity(e.target.value)}/></label><button onClick={()=>void save()}>Salvar configurações</button></div>}{msg&&<p role="status">{msg}</p>}</section>
}

