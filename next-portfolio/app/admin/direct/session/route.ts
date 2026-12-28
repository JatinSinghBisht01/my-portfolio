import type {NextRequest} from "next/server";
import {directConfig} from "../../../../lib/direct-config";
import {directHandler} from "../../../../lib/direct-session";
const handle=directHandler();
export async function POST(req:NextRequest){return handle(req,directConfig())}
