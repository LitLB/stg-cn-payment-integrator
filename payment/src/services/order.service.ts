export const wrapCustomType = async (version: number, prevCustom: any, body: any) => {
  const payload = {
    version,
    actions: [
      {
        action: 'setCustomType',
        type: {
          typeId: "type",
          key: "cartOrderCustomType"
        },
        fields: await wrapCustomFields(prevCustom, body)
      }
    ]
  }
  return payload
}

const wrapCustomFields = async (prevCustom: any, body: any) => {
  const journey = prevCustom?.fields?.journey
  const campaignGroup = prevCustom?.fields?.campaignGroup
  var fields = {
    termAndCondition_entryUid: body.entryUid,
    termAndCondition_entryVersion: body.entryVersion,
    termAndCondition_acceptTnC: body.acceptTnC,
    ...{ journey },
    ...{ campaignGroup },
  }
  
  return fields
}