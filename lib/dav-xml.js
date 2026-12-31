"use strict";

const sax=require("./vendor/sax/sax.js");
const DAV="DAV:";
const CARD="urn:ietf:params:xml:ns:carddav";
const error=()=>new Error("INVALID_DAV_XML");

function parseXML(text){
    if(typeof text!=="string"||!text.trim())throw error();
    let root=null,nodes=0;
    const stack=[];
    // Strict XML and namespace matching; no DTDs/entities/external XML resolution.
    const parser=sax.parser(true,{xmlns:true,strictEntities:true,trim:false,normalize:false});
    parser.onerror=()=>{throw error();};
    parser.ondoctype=()=>{throw error();};
    parser.onsgmldeclaration=()=>{throw error();};
    parser.onopentag=tag=>{
        if(++nodes>150000||stack.length>=32)throw error();
        const item={local:tag.local,uri:tag.uri,children:[],text:""};
        if(stack.length)stack.at(-1).children.push(item);
        else if(root)throw error();
        else root=item;
        stack.push(item);
    };
    const append=content=>{ if(stack.length)stack.at(-1).text+=content;else if(content.trim())throw error(); };
    parser.ontext=append;parser.oncdata=append;
    parser.onclosetag=()=>stack.pop();
    try {parser.write(text).close();} catch(_){throw error();}
    if(!root||stack.length||root.local!=="multistatus"||root.uri!==DAV)throw error();
    return root;
}
function children(node,uri,local){return (node?.children||[]).filter(n=>n.uri===uri&&n.local===local);}
function child(node,uri,local){return children(node,uri,local)[0];}
function statusCode(node){
    const value=node?.text.trim()||"";
    const m=/^HTTP\/\d(?:\.\d)?\s+(\d{3})(?:\s|$)/i.exec(value);
    return m?Number(m[1]):null;
}
function responses(root){
    return children(root,DAV,"response").map(node=>{
        const status=statusCode(child(node,DAV,"status"));
        const entries=children(node,DAV,"propstat").map(propstat=>({
            status:statusCode(child(propstat,DAV,"status")),
            prop:child(propstat,DAV,"prop")
        }));
        return {href:child(node,DAV,"href")?.text.trim(),status,entries};
    });
}
function prop(response,uri,local){
    for(const entry of response.entries){
        if(entry.status>=200&&entry.status<300){
            const value=child(entry.prop,uri,local);
            if(value)return value;
        }
    }
    return null;
}
function assertNoFailures(result){
    if(result.some(r=>r.status===507||r.entries.some(p=>p.status===507)))throw new Error("DAV_LIMIT");
    if(result.some(r=>r.status!==null&&(r.status<200||r.status>=300)&&r.status!==404))throw new Error("DAV_RESPONSE_ERROR");
}
module.exports={DAV,CARD,parseXML,children,child,responses,prop,assertNoFailures};
