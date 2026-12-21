export default async(page)=>{
 await page.unrouteAll({behavior:'wait'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 let savedPrice=17.9;let fail=false;let posted;let reads=0;let primeiraChave;let tentativas=0;
 const produto={id:'p1',tenant_id:'t1',nome:'Produto Teste',ativo:true,unidade:'UN',quantidade_estoque:100};
 await page.route('**/src/context/AuthContext.tsx*',r=>r.fulfill({contentType:'application/javascript',body:`export const useAuth=()=>({user:{id:'a1'},usuario:{id:'u1',tenant_id:'t1',nome:'Gerente',perfil:'GERENTE'},carregando:false,sair:async()=>{}});export const AuthProvider=({children})=>children;`}));
 await page.route('**/rest/v1/**',async r=>{
  const url=new URL(r.request().url()),table=url.pathname.split('/').at(-1);
  if(table==='romaneio'){
   reads++;
   if(url.searchParams.get('venda.tenant_id')!=='eq.t1'||url.searchParams.get('venda.item_venda.produto_id')!=='eq.p1'||url.searchParams.get('venda.status')!=='neq.CANCELADA'||!url.searchParams.get('order')?.startsWith('data_geracao.desc'))throw Error('Price query scope or ordering incorrect');
   if(fail)return r.fulfill({status:500,contentType:'application/json',body:JSON.stringify({message:'test error'})});
   return r.fulfill({contentType:'application/json',body:JSON.stringify(savedPrice===null?[]:[{venda:{item_venda:[{preco_unitario:String(savedPrice)}]}}])});
  }
  if(table==='registrar_venda'){
   posted=r.request().postDataJSON();
   if(!posted.p_chave||posted.p_tenant_id!=='t1')throw Error('Venda sem chave ou loja');
   tentativas++;
   if(tentativas===1){primeiraChave=posted.p_chave;return r.fulfill({status:500,contentType:'application/json',body:JSON.stringify({message:'Falha simulada'})});}
   if(posted.p_chave!==primeiraChave)throw Error('A repetição mudou a chave');
   savedPrice=posted.p_itens[0].preco;
   return r.fulfill({contentType:'application/json',body:JSON.stringify('vnew')});
  }
  return r.fulfill({contentType:'application/json',body:JSON.stringify(table==='produto'?[produto]:table==='cliente'?[{id:'c1',tenant_id:'t1',nome:'Cliente Teste',ativo:true,tipo:'NORMAL'}]:table==='usuario'?[{id:'u1',nome:'Gerente'}]:table==='tenant'?{nome:'Loja Teste'}:[])});
 });
 await page.setViewportSize({width:1440,height:1000});
 await page.goto('http://127.0.0.1:3183/pdv');
 const search=page.getByPlaceholder('Digite o nome do produto...');
 const price=page.getByLabel('Preço unitário de Produto Teste');
 const add=async()=>{await search.fill('Produto');await page.locator('.product-result').click();await price.waitFor();};
 await add();if(Number(await price.inputValue())!==17.9)throw Error('Last price not suggested');
 await price.fill('23.50');
 await add();if(Number(await price.inputValue())!==23.5||reads!==1)throw Error('Editing overwritten on quantity increment');
 await page.getByRole('button',{name:'Finalizar venda',exact:true}).click();
 await page.getByText('Falha simulada',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Finalizar venda',exact:true}).click();
 await page.getByRole('dialog').waitFor();
 await page.getByRole('dialog').getByRole('button',{name:'Nova venda',exact:true}).click();
 await add();if(Number(await price.inputValue())!==23.5)throw Error('Saved price not reused in next order');
 await page.reload();await add();if(Number(await price.inputValue())!==23.5)throw Error('Price not persisted after reload');
 await page.getByRole('button',{name:'Remover Produto Teste',exact:true}).click();
 savedPrice=null;await add();if(Number(await price.inputValue())!==0)throw Error('No history should require manual price');
 await page.getByRole('button',{name:'Remover Produto Teste',exact:true}).click();
 fail=true;await add();if(Number(await price.inputValue())!==0)throw Error('Failure should allow manual entry');
 await page.getByText('Não foi possível consultar o último preço. Informe o valor manualmente.',{exact:true}).waitFor();
 await page.setViewportSize({width:375,height:812});
 await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth);
 if(errors.length)throw Error(errors.join('\n'));
 return {resultado:'PASS: último preço, edição preservada, próximo pedido, recarga, tenant, histórico ausente, falha com entrada manual e mobile'};
}
