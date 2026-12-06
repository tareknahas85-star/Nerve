// 5.21.52: an installer/uninstaller "it works" claim (in the reply or in a STATE/README file the model wrote) needs a real
// command in the same run that printed exit code 0 and no crash code. Without it the app puts a warning above the reply.
export const INSTALL_CLAIM = /(installer|installation|install|uninstall|NSIS|setup|تثبيت|فك التثبيت|المثبّت|مثبّت)[^\n]{0,70}(✅|نجح|ناجح|اشتغل|يشتغل|يعمل|works|working|succe|exit\s*code:?\s*0|كود\s*0)/i

export function hasInstallProof(calls: { name?: string; key: string; out: string }[]): boolean {
  return calls.some(
    (c) =>
      /\/S\b|setup|install|nsis|uninstall/i.test(c.key) &&
      /exit\s*(code)?\s*[:=]?\s*0\b|ExitCode\s*[:=]?\s*0\b|install exit:?\s*0/i.test(c.out) &&
      !/exit\s*(code)?\s*[:=]?\s*-?[1-9]|0xc0000005|-1073741819/i.test(c.out)
  )
}

export function installClaimWithoutProof(content: string, calls: { name: string; key: string; out: string }[]): boolean {
  const inReply = INSTALL_CLAIM.test(content)
  const inFiles = calls.some((c) => /write|edit|create|append/i.test(c.name) && /STATE\.md|README|report/i.test(c.key) && INSTALL_CLAIM.test(c.key))
  return (inReply || inFiles) && !hasInstallProof(calls)
}