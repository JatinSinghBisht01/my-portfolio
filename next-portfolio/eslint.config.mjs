import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";
const rules = [...next,...ts,{ignores:["out/**",".next/**","next-env.d.ts"]}];
export default rules;
