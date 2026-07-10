import React from "react";
import Icon from "./Icon.jsx";

export default function PageTitle({ icon, title, children }) {
  return (
    <div className="page-title">
      <div className="page-title-row">
        {icon && (
          <span className="page-title-icon">
            <Icon name={icon} size={22} />
          </span>
        )}
        <h1>{title}</h1>
      </div>
      {children && <p className="view-note">{children}</p>}
    </div>
  );
}
