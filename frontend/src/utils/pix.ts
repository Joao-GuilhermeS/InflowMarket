export interface PixInput { pixKey: string; receiverName: string; city: string; amount: number; txid: string }
const clean = (s: string, n: number) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9 $%*+./:-]/g, '').trim().slice(0,n)
const field = (id: string, s: string) => {
  if (s.length > 99) throw new Error('Campo PIX muito longo.')
  return id + String(s.length).padStart(2,'0') + s
}
export function crc16Pix(s: string) {
  let crc = 0xffff
  for (const b of new TextEncoder().encode(s)) {
    crc ^= b << 8
    for (let i=0;i<8;i++) crc = crc & 0x8000 ? ((crc << 1)^0x1021)&0xffff : (crc << 1)&0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4,'0')
}
export function generatePixPayload({pixKey,receiverName,city,amount,txid}: PixInput) {
  const key=pixKey.trim(), name=clean(receiverName,25), town=clean(city,15), ref=txid.replace(/[^a-zA-Z0-9]/g,'').slice(0,25)
  if (!key || key.length>77 || /[^\x21-\x7e]/.test(key) || !name || !town || !ref || !Number.isFinite(amount) || amount<=0 || amount>9999999999.99) throw new Error('Dados PIX inválidos.')
  const s=field('00','01')+field('26',field('00','BR.GOV.BCB.PIX')+field('01',key))+field('52','0000')+field('53','986')+field('54',amount.toFixed(2))+field('58','BR')+field('59',name)+field('60',town)+field('62',field('05',ref))+'6304'
  return s+crc16Pix(s)
}

