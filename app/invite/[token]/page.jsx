import AcceptInvitation from "../../components/AcceptInvitation";

export default async function InvitationPage({ params }) {
  const { token } = await params;
  return <AcceptInvitation token={token} />;
}
