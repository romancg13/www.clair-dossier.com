const n="https://clairdossier.invalid";function i(t,e="/compte"){if(!t||t[0]!=="/"||t[1]==="/"||t[1]==="\\")return e;try{return new URL(t,n).origin===n?t:e}catch{return e}}export{i as s};
