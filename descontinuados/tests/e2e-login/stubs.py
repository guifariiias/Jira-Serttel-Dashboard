SUPABASE = r"""
(function(){
  const KEY='sb-test-auth-token';
  const listeners=[];
  const calls=(window.__calls=window.__calls||[]);
  const getS=()=>{try{return JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){return null}};
  const emit=(ev,s)=>listeners.slice().forEach(cb=>{try{cb(ev,s)}catch(e){console.error(e)}});
  const thenable=(v)=>{const p=Promise.resolve(v);p.eq=()=>thenable(v);p.select=()=>thenable(v);p.order=()=>thenable(v);p.maybeSingle=()=>thenable({data:null,error:null});p.single=()=>thenable({data:null,error:null});return p};
  function client(){
    const hash=new URLSearchParams(location.hash.replace(/^#/,''));
    if(hash.get('access_token')){
      localStorage.setItem(KEY,JSON.stringify({access_token:'rec',user:{id:'u1',email:'rec@x.com'}}));
    }
    return {
      auth:{
        async getSession(){return {data:{session:getS()},error:null}},
        onAuthStateChange(cb){
          listeners.push(cb);
          setTimeout(()=>{
            const s=getS();
            if(hash.get('type')==='recovery'&&hash.get('access_token')) cb('PASSWORD_RECOVERY',s); else cb('INITIAL_SESSION',s);
          },0);
          return {data:{subscription:{unsubscribe(){}}}};
        },
        async signInWithPassword({email,password}){
          await new Promise(r=>setTimeout(r,150));
          if(email==='ana@serttel.com.br'&&password==='correta123'){
            const s={access_token:'tok',user:{id:'u1',email}};
            localStorage.setItem(KEY,JSON.stringify(s)); emit('SIGNED_IN',s);
            return {data:{user:s.user,session:s},error:null};
          }
          return {data:{},error:{message:'Invalid login credentials'}};
        },
        async signOut(){localStorage.removeItem(KEY);emit('SIGNED_OUT',null);return {error:null}},
        async signInWithOtp({email,options}){
          calls.push({fn:'otp',email,options});
          if(email==='limite@serttel.com.br') return {error:{message:'email rate limit exceeded'}};
          if(email==='naoexiste@serttel.com.br') return {error:{message:'Signups not allowed for otp'}};
          return {data:{},error:null};
        },
        async resetPasswordForEmail(email,opts){
          calls.push({fn:'reset',email,redirectTo:opts&&opts.redirectTo});
          if(email==='limite@serttel.com.br') return {error:{message:'email rate limit exceeded'}};
          return {error:null};
        },
        async updateUser({password}){
          if(!getS()) return {error:{message:'Auth session missing!'}};
          if(password==='igual1234') return {error:{message:'New password should be different from the old password.'}};
          calls.push({fn:'update',password}); return {data:{},error:null};
        }
      },
      from(){return thenable({data:[],error:null})},
      rpc(){return thenable({data:null,error:null})},
      channel(){const c={on(){return c},subscribe(){return c}};return c},
      removeChannel(){},
      storage:{from(){return {createSignedUrl:async()=>({data:null,error:null})}}}
    };
  }
  window.supabase={createClient:client};
})();
"""
# Stub genérico (Proxy) para Chart.js, XLSX, jsPDF, Sortable: aceita qualquer acesso/chamada/new.
GENERIC = r"""
(function(){
  function mk(){ const f=function(){}; return new Proxy(f,{get:(t,k)=>k===Symbol.toPrimitive?()=>'':(k==='then'?undefined:mk()),apply:()=>mk(),construct:()=>mk(),set:()=>true}); }
  ['Chart','XLSX','Sortable'].forEach(n=>{window[n]=mk()});
  window.jspdf=mk(); window.jsPDF=mk();
})();
"""
