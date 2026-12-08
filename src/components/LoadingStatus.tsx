export function LoadingStatus({label}:{label:string}) {
  return <p className="loading-status" role="status"><span aria-hidden="true" />{label}</p>;
}
