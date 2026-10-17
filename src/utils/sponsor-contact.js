function getSponsorWhatsappContact(sponsor) {
  if (sponsor?.whatsapp_visible_to_direct_referrals !== true) {
    return null;
  }

  const whatsapp = String(sponsor.whatsapp || "").trim();
  return whatsapp || null;
}

module.exports = { getSponsorWhatsappContact };
